/* ============================================================
   MÓDULO STOCK - SISTEMA DE GESTIÓN INTEGRAL (SGI)
   Archivo: gestion-integral/js/stock.js
   v2.1 - Extraído de sgi.js v5.2 + código correlativo único
          + validación de códigos duplicados corregida (editar/crear)

   Responsabilidades:
   - Render de la tabla de accesorios en stock (con vínculo a venta
     preservado tal cual: campo `ventaId`).
   - Crear / editar / eliminar accesorio de stock (tipo, detalle,
     variante, costo, stock). Si el registro ya tenía `ventaId` u otros
     campos extras, se preservan al editar.
   - Asignación de `codigo` correlativo único persistido en
     `appState.ultimoCodigoProducto` (se inicializa según el máximo
     existente en stock / armas / tacos / otrosAccesorios + 1,
     empezando en 1). Visible en la tabla como "Cód. #N".
   - Permite editar manualmente `codigo` en openStockModal, validando
     que no se repita con OTRO registro de stock ni con OTROS ítems
     de tarjetas (armas / tacos / otrosAccesorios).
   - Al editar un producto de Stock vinculado a una tarjeta, el propio
     ítem vinculado (itemId) y el propio registro de Stock quedan
     EXCLUIDOS de la validación, permitiendo guardar cambios de
     costo/stock/tipo/detalle sin falsos positivos de "código en uso".

   REGLAS DE COEXISTENCIA CON sgi.js:
   - NO redeclara appState, showToast, showModal, closeModal,
     saveToLocalStorage, escapeHtml, formatNumber, generarId.
   - Usa helpers defensivos y fallbacks si el DOM o el núcleo no
     están listos.
   - Expone en window las funciones del módulo (renderStock,
     openStockModal, guardarStock, eliminarStock) y un alias
     `saveStock` para compatibilidad con el HTML o código previo
     de sgi.js.
   ============================================================ */

(function () {
    'use strict';

    // ==================== HELPERS DEFENSIVOS ====================

    function _toast(msg, tipo) {
        if (typeof window.showToast === 'function') return window.showToast(msg, tipo);
        console.log('[stock/toast]', tipo || 'info', msg);
    }

    function _escape(str) {
        if (typeof window.escapeHtml === 'function') return window.escapeHtml(str);
        if (str === null || str === undefined) return '';
        return String(str)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    function _formatNumber(n) {
        if (typeof window.formatNumber === 'function') return window.formatNumber(n);
        var num = Number(n);
        return isFinite(num) ? num.toFixed(2) : '0.00';
    }

    function _generarId(prefijo) {
        if (typeof window.generarId === 'function') return window.generarId(prefijo);
        return prefijo + '_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);
    }

    function _persistir() {
        if (typeof window.saveToLocalStorage === 'function') return window.saveToLocalStorage();
        if (typeof window.guardarEstado === 'function') return window.guardarEstado();
    }

    function _showModal(html) {
        if (typeof window.showModal === 'function') return window.showModal(html);
        var c = document.getElementById('modalContainer');
        var k = document.getElementById('modalContent');
        if (c && k) { k.innerHTML = html; c.classList.remove('hidden'); }
    }

    function _closeModal() {
        if (typeof window.closeModal === 'function') return window.closeModal();
        var c = document.getElementById('modalContainer');
        if (c) c.classList.add('hidden');
    }

    function _getState() {
        if (typeof window.appState === 'object' && window.appState !== null) {
            if (!Array.isArray(window.appState.stock)) window.appState.stock = [];
            return window.appState;
        }
        console.warn('[stock] appState no disponible; usando objeto temporal.');
        if (!window.appState) window.appState = {};
        if (!Array.isArray(window.appState.stock)) window.appState.stock = [];
        return window.appState;
    }

    // ==================== CONTADOR CORRELATIVO ÚNICO ====================
    /**
     * Calcula el mayor código existente en stock + armas + tacos +
     * otrosAccesorios y devuelve (mayor + 1), mínimo 1.
     */
    function _calcularSiguienteCodigoDesde(state) {
        var maxCodigo = 0;
        function considerar(val) {
            var n = parseInt(val, 10);
            if (isFinite(n) && n > maxCodigo) maxCodigo = n;
        }
        (state.stock || []).forEach(function (s) { if (s && s.codigo !== undefined) considerar(s.codigo); });
        ['armas', 'tacos', 'otrosAccesorios'].forEach(function (grupo) {
            (state[grupo] || []).forEach(function (t) {
                if (!t || !Array.isArray(t.items)) return;
                t.items.forEach(function (it) { if (it && it.codigo !== undefined) considerar(it.codigo); });
            });
        });
        return maxCodigo + 1;
    }

    /**
     * Asegura que state.ultimoCodigoProducto exista y sea >= siguiente calculado.
     */
    function _asegurarContador(state) {
        var minimo = _calcularSiguienteCodigoDesde(state);
        var actual = parseInt(state.ultimoCodigoProducto, 10);
        if (!isFinite(actual) || actual < minimo) {
            state.ultimoCodigoProducto = minimo;
        }
        return state;
    }

    /**
     * Reserva y devuelve el siguiente código correlativo único.
     */
    function _siguienteCodigo(state) {
        _asegurarContador(state);
        var codigo = parseInt(state.ultimoCodigoProducto, 10) || 1;
        state.ultimoCodigoProducto = codigo + 1;
        return codigo;
    }

    // ==================== VALIDACIÓN DE CÓDIGO ÚNICO ====================
    /**
     * Devuelve true si `codigo` ya está en uso por OTRO producto/ítem,
     * excluyendo explícitamente:
     *   - el registro de Stock cuyo id === excluirStockId
     *   - el ítem de tarjeta cuyo id === excluirItemId
     *   - cualquier ítem de tarjeta cuyo codigo coincida con
     *     `codigoActualVinculado` cuando se está editando el registro de
     *     Stock que lo posee (evita falsos positivos al guardar sin
     *     cambiar el código).
     *
     * @param {object} state
     * @param {number|string} codigo            Código a validar.
     * @param {string} [excluirStockId]         id del registro de Stock en edición.
     * @param {string} [excluirItemId]          id del ítem vinculado en edición.
     * @param {number|string} [codigoActualVinculado] Código actual del ítem vinculado.
     * @returns {boolean}
     */
    function _codigoEnUso(state, codigo, excluirStockId, excluirItemId, codigoActualVinculado) {
        if (codigo === undefined || codigo === null) return false;
        var cod = parseInt(codigo, 10);
        if (!isFinite(cod)) return false;

        var codVinculado = null;
        if (codigoActualVinculado !== undefined && codigoActualVinculado !== null) {
            var cv = parseInt(codigoActualVinculado, 10);
            if (isFinite(cv)) codVinculado = cv;
        }

        // 1) Validar en stock, ignorando el propio registro en edición
        var enStock = (state.stock || []).some(function (s) {
            if (!s) return false;
            if (excluirStockId && String(s.id) === String(excluirStockId)) return false;
            return s.codigo !== undefined && parseInt(s.codigo, 10) === cod;
        });
        if (enStock) return true;

        // 2) Validar en tarjetas, ignorando el ítem vinculado en edición
        var enTarjetas = ['armas', 'tacos', 'otrosAccesorios'].some(function (grupo) {
            return (state[grupo] || []).some(function (t) {
                if (!t || !Array.isArray(t.items)) return false;
                return t.items.some(function (it) {
                    if (!it || it.codigo === undefined) return false;
                    var itCod = parseInt(it.codigo, 10);
                    if (!isFinite(itCod) || itCod !== cod) return false;

                    // Excluir el propio ítem en edición
                    if (excluirItemId && String(it.id) === String(excluirItemId)) {
                        return false;
                    }
                    // Excluir ítems cuyo código sea el actualmente vinculado
                    // al registro de Stock en edición (evita bloqueo al
                    // guardar sin haber cambiado el código).
                    if (codVinculado !== null && itCod === codVinculado) {
                        return false;
                    }
                    return true;
                });
            });
        });
        return enTarjetas;
    }

    // ==================== RENDER STOCK ====================
    function renderStock() {
        var tbody = document.getElementById('stockTableBody');
        if (!tbody) return;

        var state = _getState();
        var lista = state.stock || [];

        if (!lista.length) {
            tbody.innerHTML = '<tr><td colspan="8" class="text-center py-8 text-slate-400">Sin accesorios en stock</td></tr>';
            return;
        }

        tbody.innerHTML = lista.map(function (s, i) {
            if (!s || typeof s !== 'object') return '';
            var ventaRef = s.ventaId
                ? '<span class="text-xs font-mono">#' + _escape(String(s.ventaId).slice(-4)) + '</span>'
                : '<span class="text-slate-400">-</span>';
            var codigoTxt = (s.codigo !== undefined)
                ? '<span class="inline-block text-[11px] font-mono bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded">Cód. #' + _escape(String(s.codigo)) + '</span>'
                : '<span class="text-slate-400">-</span>';
            var varianteTxt = s.variante
                ? '<div class="text-[11px] text-slate-500">' + _escape(s.variante) + '</div>'
                : '';
            var estadoTxt = s.estadoAccesorio
                ? '<div class="text-[11px] text-slate-500">Estado: ' + _escape(s.estadoAccesorio) + '</div>'
                : '';
            return ''
                + '<tr>'
                +   '<td class="px-4 py-3 text-xs text-slate-500">#' + (i + 1) + '</td>'
                +   '<td class="px-4 py-3">' + codigoTxt + '</td>'
                +   '<td class="px-4 py-3">' + _escape(s.tipo || '') + '</td>'
                +   '<td class="px-4 py-3">' + _escape(s.detalle || '') + varianteTxt + estadoTxt + '</td>'
                +   '<td class="px-4 py-3">Q ' + _formatNumber(s.costo || 0) + '</td>'
                +   '<td class="px-4 py-3">' + Number(s.stock || 0) + '</td>'
                +   '<td class="px-4 py-3 text-center">' + ventaRef + '</td>'
                +   '<td class="px-4 py-3 text-center whitespace-nowrap">'
                +     '<button onclick="openStockModal(\'' + _escape(s.id) + '\')" class="text-slate-400 hover:text-primary p-1" title="Editar">✏️</button>'
                +     '<button onclick="eliminarStock(\'' + _escape(s.id) + '\')" class="text-slate-400 hover:text-danger p-1" title="Eliminar">🗑️</button>'
                +   '</td>'
                + '</tr>';
        }).join('');
    }

    // ==================== MODAL CREAR / EDITAR ACCESORIO ====================
    function openStockModal(id) {
        var state = _getState();
        var s = id
            ? (state.stock || []).find(function (x) { return String(x.id) === String(id); })
            : null;

        // Código sugerido para nuevos registros (previsualización del siguiente
        // correlativo sin reservarlo todavía; solo se reserva al guardar).
        _asegurarContador(state);
        var codigoSugerido = s && s.codigo !== undefined
            ? s.codigo
            : (parseInt(state.ultimoCodigoProducto, 10) || 1);

        var grupoKeyTxt = (s && s.grupoKey) ? _escape(s.grupoKey) : '';
        var tarjetaIdTxt = (s && s.tarjetaId) ? _escape(s.tarjetaId) : '';
        var itemIdTxt = (s && s.itemId) ? _escape(s.itemId) : '';

        _showModal(''
            + '<form onsubmit="guardarStock(event, \'' + (id || '') + '\')" class="p-5 max-h-[90vh] overflow-y-auto">'
            +   '<h3 class="text-lg font-bold mb-4">' + (id ? '✏️ Editar' : '➕ Nuevo') + ' Accesorio</h3>'
            +   '<div class="space-y-3">'
            +     '<label class="block text-xs font-semibold text-slate-600 mb-1" for="stock-codigo">Código</label>'
            +     '<input id="stock-codigo" type="number" name="codigo" min="1" step="1" value="' + _escape(String(codigoSugerido)) + '" class="w-full border rounded p-2 text-sm font-mono">'
            +     '<p class="text-[11px] text-slate-500 -mt-1">Se sugiere el siguiente correlativo. Puedes ajustarlo; no se permiten duplicados.</p>'
            +     '<input type="text" name="tipo" required placeholder="Tipo (ej. Glock Gen 4)" value="' + _escape(s && s.tipo || '') + '" class="w-full border rounded p-2 text-sm">'
            +     '<input type="text" name="detalle" placeholder="Detalle (ej. Standard 9mm/.40 Embudo)" value="' + _escape(s && s.detalle || '') + '" class="w-full border rounded p-2 text-sm">'
            +     '<input type="text" name="variante" placeholder="Variante (opcional)" value="' + _escape(s && s.variante || '') + '" class="w-full border rounded p-2 text-sm">'
            +     '<input type="number" name="costo" placeholder="Costo" step="0.01" min="0" value="' + (s && s.costo !== undefined ? s.costo : 0) + '" class="w-full border rounded p-2 text-sm">'
            +     '<input type="number" name="stock" placeholder="Stock" step="any" min="0" value="' + (s && s.stock !== undefined ? s.stock : 0) + '" class="w-full border rounded p-2 text-sm">'
            +   '</div>'
            +   '<div class="mt-5 flex justify-end gap-2">'
            +     '<button type="button" onclick="closeModal()" class="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded">Cancelar</button>'
            +     '<button type="submit" class="px-4 py-2 text-sm bg-primary text-white rounded">Guardar</button>'
            +   '</div>'
            + '</form>'
        );

        // Metadatos de vínculo (no editables, se conservan al guardar).
        // Se guardan como atributos data-* en el propio form para no añadir
        // campos visibles ni romper el diseño.
        var formEl = document.querySelector('#modalContent form');
        if (formEl) {
            formEl.setAttribute('data-grupo-key', grupoKeyTxt);
            formEl.setAttribute('data-tarjeta-id', tarjetaIdTxt);
            formEl.setAttribute('data-item-id', itemIdTxt);
            if (s && s.ventaId !== undefined) {
                formEl.setAttribute('data-venta-id', String(s.ventaId || ''));
            }
            // Código actual del registro (para detectar si el usuario lo cambió)
            if (s && s.codigo !== undefined) {
                formEl.setAttribute('data-codigo-actual', String(s.codigo));
            }
            // Código actual del ítem vinculado (si existe) para excluirlo
            // de la validación de duplicados al guardar sin cambiar el código.
            if (s && s.grupoKey && s.tarjetaId && s.itemId) {
                var grupo = state[s.grupoKey] || [];
                var tarjeta = grupo.find(function (t) { return String(t.id) === String(s.tarjetaId); });
                if (tarjeta && Array.isArray(tarjeta.items)) {
                    var itemVinc = tarjeta.items.find(function (it) {
                        return String(it.id) === String(s.itemId);
                    });
                    if (itemVinc && itemVinc.codigo !== undefined) {
                        formEl.setAttribute('data-codigo-vinculado', String(itemVinc.codigo));
                    }
                }
            }
        }
    }

    // ==================== GUARDAR ACCESORIO ====================
    /**
     * Renombrada de `saveStock` (en sgi.js) a `guardarStock`.
     * Se expone también `window.saveStock` (solo si no existe) para
     * compatibilidad con HTML/JS previos que usen `onsubmit="saveStock(...)"`.
     *
     * Preserva campos extras (por ejemplo `ventaId`, `stockVinculado`,
     * `variante`, `estadoAccesorio`, `grupoKey`, `tarjetaId`, `itemId`)
     * al editar un accesorio existente.
     *
     * Asigna `codigo` correlativo único al crear, o conserva el existente
     * al editar. Valida que no se repita (excluyendo el propio registro
     * de Stock y el ítem vinculado de tarjeta).
     */
    function guardarStock(e, id) {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();

        var state = _getState();
        var form = e && e.target ? e.target : null;
        if (!form) return;

        var data = Object.fromEntries(new FormData(form).entries());

        var tipo = (data.tipo || '').trim();
        var detalle = (data.detalle || '').trim();
        var variante = (data.variante || '').trim();
        var costo = parseFloat(data.costo) || 0;
        var stock = parseFloat(data.stock) || 0;
        var codigoRaw = data.codigo;
        var codigoManual = (codigoRaw !== undefined && codigoRaw !== null && String(codigoRaw).trim() !== '')
            ? parseInt(codigoRaw, 10)
            : NaN;

        if (!tipo) {
            _toast('⚠️ El tipo es obligatorio', 'warning');
            return;
        }

        if (isFinite(codigoManual) && codigoManual < 1) {
            _toast('⚠️ El código debe ser un entero mayor o igual a 1', 'warning');
            return;
        }

        _asegurarContador(state);

        if (id) {
            // -------- EDICIÓN --------
            var s = (state.stock || []).find(function (x) { return String(x.id) === String(id); });
            if (!s) {
                _toast('⚠️ Accesorio no encontrado', 'danger');
                return;
            }

            // Leer metadatos de vínculo guardados en el form
            var itemIdVinculado = form.getAttribute('data-item-id') || s.itemId || '';
            var codigoVinculadoRaw = form.getAttribute('data-codigo-vinculado');
            var codigoVinculado = null;
            if (codigoVinculadoRaw !== null && String(codigoVinculadoRaw).trim() !== '') {
                var cv = parseInt(codigoVinculadoRaw, 10);
                if (isFinite(cv)) codigoVinculado = cv;
            }
            // Si no había data-codigo-vinculado, intentar deducirlo del stock actual
            if (codigoVinculado === null && s.codigo !== undefined) {
                codigoVinculado = parseInt(s.codigo, 10);
                if (!isFinite(codigoVinculado)) codigoVinculado = null;
            }

            // Determinar el código final
            var codigoActual = (s.codigo !== undefined) ? parseInt(s.codigo, 10) : NaN;
            var codigoFinal;
            if (isFinite(codigoManual) && codigoManual >= 1) {
                codigoFinal = codigoManual;
            } else if (isFinite(codigoActual)) {
                codigoFinal = codigoActual;
            } else {
                codigoFinal = _siguienteCodigo(state);
            }

            // Solo validar duplicados si el código CAMBIÓ respecto al actual.
            // Si el usuario no cambió el código, permitir guardar sin bloquear.
            var codigoCambio = !(isFinite(codigoActual) && codigoFinal === codigoActual);
            if (codigoCambio) {
                if (_codigoEnUso(state, codigoFinal, s.id, itemIdVinculado, codigoVinculado)) {
                    _toast('⚠️ El código #' + codigoFinal + ' ya está en uso', 'warning');
                    return;
                }
            }

            s.codigo = codigoFinal;
            s.tipo = tipo;
            s.detalle = detalle;
            s.variante = variante;
            s.costo = costo;
            s.stock = stock;
            // Preserva metadatos de vínculo (no editables visualmente, pero
            // conservados por si existían):
            //   s.ventaId, s.stockVinculado, s.estadoAccesorio,
            //   s.grupoKey, s.tarjetaId, s.itemId se mantienen tal cual.
            s.updatedAt = Date.now();
        } else {
            // -------- CREACIÓN --------
            var codigoNuevo;
            if (isFinite(codigoManual) && codigoManual >= 1) {
                // En creación, el propio registro aún no existe: excluirStockId
                // debe ser null y no hay ítem vinculado.
                if (_codigoEnUso(state, codigoManual, null, null, null)) {
                    _toast('⚠️ El código #' + codigoManual + ' ya está en uso', 'warning');
                    return;
                }
                codigoNuevo = codigoManual;
                // Avanzar el contador si el manual supera el actual
                if (codigoNuevo >= state.ultimoCodigoProducto) {
                    state.ultimoCodigoProducto = codigoNuevo + 1;
                }
            } else {
                codigoNuevo = _siguienteCodigo(state);
            }

            state.stock.push({
                id: _generarId('stk'),
                codigo: codigoNuevo,
                tipo: tipo,
                detalle: detalle,
                variante: variante,
                costo: costo,
                stock: stock,
                ventaId: null,
                createdAt: Date.now()
            });
        }

        _asegurarContador(state);
        _persistir();
        renderStock();
        _closeModal();
        _toast('✅ Accesorio guardado', 'success');
    }

    // ==================== ELIMINAR ACCESORIO ====================
    function eliminarStock(id) {
        if (!id) return;
        if (!confirm('¿Eliminar accesorio?')) return;

        var state = _getState();
        state.stock = (state.stock || []).filter(function (x) {
            return String(x.id) !== String(id);
        });

        _persistir();
        renderStock();
    }

    // ==================== EXPOSICIÓN GLOBAL ====================
    // Solo exponemos si NO existen ya en window (permite cargar en cualquier orden).
    var exports = {
        renderStock: renderStock,
        openStockModal: openStockModal,
        guardarStock: guardarStock,
        eliminarStock: eliminarStock
    };
    Object.keys(exports).forEach(function (k) {
        if (typeof window[k] !== 'function') {
            window[k] = exports[k];
        } else {
            console.log('[stock] window.' + k + ' ya existía; se respeta.');
        }
    });

    // Alias de compatibilidad: si el HTML viejo usa saveStock(...)
    if (typeof window.saveStock !== 'function') {
        window.saveStock = guardarStock;
    }

    // ==================== INICIALIZACIÓN DEFENSIVA ====================
    function _bootstrap() {
        try {
            var tabStock = document.getElementById('tab-stock');
            var isVisible = tabStock && !tabStock.classList.contains('hidden');
            if (isVisible) renderStock();
        } catch (e) {
            console.warn('[stock] bootstrap warn:', e);
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', _bootstrap);
    } else {
        _bootstrap();
    }

    console.log('[stock.js] Módulo Stock v2.1 cargado correctamente.');
})();