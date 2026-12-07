/* ============================================================
   MÓDULO HERRAMIENTAS - SISTEMA DE GESTIÓN INTEGRAL (SGI)
   Archivo: gestion-integral/js/herramientas.js
   v1.1 - Extraído de sgi.js v5.2
          + campo opcional `link` (tienda en línea)
          + vinculación múltiple con proveedores (proveedoresIds)
          + agregar herramienta al carrito por proveedor
          + limpieza de carrito al eliminar herramienta

   Responsabilidades:
   - Render de la grilla de herramientas (activas)
   - Crear / editar / eliminar herramienta (nombre, tipo, estado, link)
   - Vincular N proveedores a una herramienta
   - Agregar herramienta al carrito agrupado por proveedor
   - Quitar vínculos al eliminar herramienta (proveedores y carrito)

   REGLAS DE COEXISTENCIA CON sgi.js:
   - NO redeclara appState, showToast, showModal, closeModal,
     saveToLocalStorage, escapeHtml, generarId.
   - Usa helpers defensivos y fallbacks si el DOM o el núcleo
     no están listos.
   - Expone en window las funciones del módulo (renderHerramientas,
     openHerramientaModal, guardarHerramienta, eliminarHerramienta,
     openVincularProveedorHerramientaModal,
     guardarVinculosProveedorHerramienta,
     quitarVinculoProveedorHerramienta,
     agregarHerramientaAlCarrito) y un alias `saveHerramienta`
     para compatibilidad con el HTML o código previo de sgi.js.
   ============================================================ */

(function () {
    'use strict';

    // ==================== HELPERS DEFENSIVOS ====================

    function _toast(msg, tipo) {
        if (typeof window.showToast === 'function') return window.showToast(msg, tipo);
        console.log('[herramientas/toast]', tipo || 'info', msg);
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
            if (!Array.isArray(window.appState.herramientas)) window.appState.herramientas = [];
            if (!Array.isArray(window.appState.proveedores)) window.appState.proveedores = [];
            if (!window.appState.carritoCompras || typeof window.appState.carritoCompras !== 'object') {
                window.appState.carritoCompras = {};
            }
            return window.appState;
        }
        console.warn('[herramientas] appState no disponible; usando objeto temporal.');
        if (!window.appState) window.appState = {};
        if (!Array.isArray(window.appState.herramientas)) window.appState.herramientas = [];
        if (!Array.isArray(window.appState.proveedores)) window.appState.proveedores = [];
        if (!window.appState.carritoCompras || typeof window.appState.carritoCompras !== 'object') {
            window.appState.carritoCompras = {};
        }
        return window.appState;
    }

    // ==================== NORMALIZACIÓN DE ENLACE (LINK) ====================
    /**
     * Sanitiza/normaliza un enlace introducido por el usuario.
     * - Vacío/null/undefined -> "".
     * - Esquema http:// o https:// válido -> se respeta (normalizado).
     * - Esquema distinto (javascript:, data:, ftp:, file:, etc.) -> "".
     * - Sin esquema (ej. "www.tienda.com") -> antepone "https://".
     */
    function _normalizarLink(raw) {
        if (raw === null || raw === undefined) return '';
        var str = String(raw).trim();
        if (!str) return '';

        var m = str.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
        if (m) {
            var esquema = m[1].toLowerCase();
            if (esquema !== 'http' && esquema !== 'https') return '';
            try {
                var u = new URL(str);
                if (u.protocol === 'http:' || u.protocol === 'https:') return u.href;
            } catch (e) {
                return '';
            }
            return '';
        }

        var conEsquema = 'https://' + str;
        try {
            var u2 = new URL(conEsquema);
            if (u2.protocol !== 'https:') return '';
            return u2.href;
        } catch (e) {
            return '';
        }
    }

    // ==================== NORMALIZACIÓN DE PROVEEDORES VINCULADOS ====================
    function _getProveedoresDeHerramienta(h) {
        if (!h || typeof h !== 'object') return [];
        var set = {};
        var result = [];
        function add(id) {
            if (!id) return;
            var key = String(id);
            if (!set[key]) { set[key] = true; result.push(key); }
        }
        if (Array.isArray(h.proveedoresIds)) h.proveedoresIds.forEach(add);
        if (Array.isArray(h.proveedoresVinculados)) h.proveedoresVinculados.forEach(add);
        if (h.proveedorId) add(h.proveedorId);
        return result;
    }

    function _setProveedoresDeHerramienta(h, ids) {
        if (!h || typeof h !== 'object') return;
        var limpio = Array.from(new Set((ids || []).map(String).filter(Boolean)));
        h.proveedoresIds = limpio;
        if (limpio.length === 1) h.proveedorId = limpio[0];
        else delete h.proveedorId;
        h.proveedoresVinculados = limpio.slice();
    }

    // ==================== RENDER HERRAMIENTAS ====================
    function renderHerramientas() {
        var cont = document.getElementById('herramientasContainer');
        if (!cont) return;

        var state = _getState();
        var lista = state.herramientas || [];
        var proveedoresList = state.proveedores || [];

        if (!lista.length) {
            cont.innerHTML = '<div class="proveedor-empty">Sin herramientas</div>';
            return;
        }

        cont.innerHTML = lista.map(function (h) {
            if (!h || typeof h !== 'object') return '';

            // Enlace seguro (si existe)
            var linkHtml = '';
            if (h.link) {
                var linkSeguro = _normalizarLink(h.link);
                if (linkSeguro) {
                    linkHtml = '<p class="text-xs mb-2">'
                        + '🌐 <a href="' + _escape(linkSeguro) + '" '
                        + 'target="_blank" rel="noopener noreferrer" '
                        + 'style="color:#0ea5e9;text-decoration:underline;word-break:break-all;">'
                        + _escape(linkSeguro)
                        + '</a></p>';
                }
            }

            // Chips de proveedores vinculados
            var vinculados = _getProveedoresDeHerramienta(h);
            var chipsHtml = vinculados.length
                ? '<div class="clientes-vinculados-list" style="margin-top:.5rem;">'
                    + vinculados.map(function (pid) {
                        var prov = proveedoresList.find(function (p) { return String(p.id) === String(pid); });
                        var nombre = prov ? (prov.nombre || 'Proveedor') : ('#' + pid);
                        return '<span class="cliente-vinculado-chip" title="Proveedor vinculado">'
                            + '🔗 ' + _escape(nombre)
                            + '<span class="remove-link" '
                            + 'onclick="quitarVinculoProveedorHerramienta(\'' + _escape(h.id) + '\',\'' + _escape(pid) + '\')" '
                            + 'title="Quitar vínculo">×</span>'
                            + '</span>';
                    }).join('')
                    + '</div>'
                : '<p class="text-xs text-slate-400" style="margin-top:.5rem;">Sin proveedor vinculado</p>';

            return ''
                + '<div class="usuario-card">'
                +   '<p class="font-semibold text-slate-800 mb-1">' + _escape(h.nombre || 'Herramienta') + '</p>'
                +   '<p class="text-xs text-slate-500 mb-2">' + _escape(h.tipo || '') + '</p>'
                +   '<p class="text-xs text-slate-700 mb-2">Estado: ' + _escape(h.estado || 'disponible') + '</p>'
                +   linkHtml
                +   chipsHtml
                +   '<div class="flex gap-2 mt-3 flex-wrap">'
                +     '<button onclick="openHerramientaModal(\'' + _escape(h.id) + '\')" class="text-xs bg-slate-200 px-2 py-1 rounded" title="Editar">✏️</button>'
                +     '<button onclick="eliminarHerramienta(\'' + _escape(h.id) + '\')" class="text-xs bg-red-100 text-red-600 px-2 py-1 rounded" title="Eliminar">🗑️</button>'
                +     '<button onclick="openVincularProveedorHerramientaModal(\'' + _escape(h.id) + '\')" class="text-xs bg-amber-100 text-amber-700 px-2 py-1 rounded" title="Vincular proveedor(es)">🔗 Vincular</button>'
                +     '<button onclick="agregarHerramientaAlCarrito(\'' + _escape(h.id) + '\')" class="text-xs bg-emerald-100 text-emerald-700 px-2 py-1 rounded" title="Agregar al carrito">🛒 Al carrito</button>'
                +   '</div>'
                + '</div>';
        }).join('');
    }

    // ==================== MODAL CREAR / EDITAR HERRAMIENTA ====================
    function openHerramientaModal(id) {
        var state = _getState();
        var h = id
            ? (state.herramientas || []).find(function (x) { return String(x.id) === String(id); })
            : null;

        _showModal(''
            + '<form onsubmit="guardarHerramienta(event, \'' + (id || '') + '\')" class="p-5 max-h-[90vh] overflow-y-auto">'
            +   '<h3 class="text-lg font-bold mb-4">' + (id ? '✏️ Editar' : '➕ Nueva') + ' Herramienta</h3>'
            +   '<div class="space-y-3">'
            +     '<input type="text" name="nombre" required placeholder="Nombre" value="' + _escape(h && h.nombre || '') + '" class="w-full border rounded p-2 text-sm">'
            +     '<input type="text" name="tipo" placeholder="Tipo" value="' + _escape(h && h.tipo || '') + '" class="w-full border rounded p-2 text-sm">'
            +     '<input type="text" name="estado" placeholder="Estado" value="' + _escape(h && h.estado || 'disponible') + '" class="w-full border rounded p-2 text-sm">'
            +     '<input type="text" name="link" placeholder="Enlace de tienda en línea (opcional)" value="' + _escape(h && h.link || '') + '" class="w-full border rounded p-2 text-sm">'
            +     '<p class="text-[11px] text-slate-500 -mt-1">Si escribes "www.tienda.com" se guardará como "https://www.tienda.com". Solo se permiten enlaces http/https.</p>'
            +   '</div>'
            +   '<div class="mt-5 flex justify-end gap-2">'
            +     '<button type="button" onclick="closeModal()" class="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded">Cancelar</button>'
            +     '<button type="submit" class="px-4 py-2 text-sm bg-herramienta text-white rounded">Guardar</button>'
            +   '</div>'
            + '</form>'
        );
    }

    // ==================== GUARDAR HERRAMIENTA ====================
    function guardarHerramienta(e, id) {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();

        var state = _getState();
        var form = e && e.target ? e.target : null;
        if (!form) return;

        var data = Object.fromEntries(new FormData(form).entries());

        // Normalizar y validar link
        var linkRaw = data.link;
        var linkNormalizado = _normalizarLink(linkRaw);
        if (linkRaw && String(linkRaw).trim() !== '' && !linkNormalizado) {
            _toast('⚠️ Enlace inválido: solo se permiten http:// o https://', 'warning');
            return;
        }

        var payload = {
            nombre: (data.nombre || '').trim(),
            tipo: (data.tipo || '').trim(),
            estado: (data.estado || '').trim() || 'disponible',
            link: linkNormalizado
        };

        if (!payload.nombre) {
            _toast('⚠️ El nombre es obligatorio', 'warning');
            return;
        }

        if (id) {
            var h = (state.herramientas || []).find(function (x) { return String(x.id) === String(id); });
            if (h) {
                // Preservar vínculos de proveedores y createdAt
                var provs = _getProveedoresDeHerramienta(h);
                h.nombre = payload.nombre;
                h.tipo = payload.tipo;
                h.estado = payload.estado;
                h.link = payload.link;
                _setProveedoresDeHerramienta(h, provs);
                h.updatedAt = Date.now();
            }
        } else {
            state.herramientas.push({
                id: _generarId('herr'),
                nombre: payload.nombre,
                tipo: payload.tipo,
                estado: payload.estado,
                link: payload.link,
                proveedoresIds: [],
                createdAt: Date.now()
            });
        }

        _persistir();
        renderHerramientas();
        _closeModal();
        _toast('✅ Herramienta guardada', 'success');
    }

    // ==================== ELIMINAR HERRAMIENTA ====================
    function eliminarHerramienta(id) {
        if (!id) return;
        if (!confirm('¿Eliminar herramienta?')) return;

        var state = _getState();
        state.herramientas = (state.herramientas || []).filter(function (x) {
            return String(x.id) !== String(id);
        });

        // Limpiar ítems del carrito vinculados a esta herramienta
        if (state.carritoCompras && typeof state.carritoCompras === 'object') {
            Object.keys(state.carritoCompras).forEach(function (provId) {
                var arr = state.carritoCompras[provId];
                if (Array.isArray(arr)) {
                    state.carritoCompras[provId] = arr.filter(function (it) {
                        return String(it.herramientaId) !== String(id);
                    });
                    if (!state.carritoCompras[provId].length) delete state.carritoCompras[provId];
                }
            });
        }

        _persistir();
        renderHerramientas();
        if (typeof window.renderCarritoCompras === 'function') {
            try { window.renderCarritoCompras(); } catch (err) { console.warn(err); }
        }
        _toast('Herramienta eliminada', 'success');
    }

    // ==================== VINCULAR PROVEEDORES (MÚLTIPLES) ====================
    function openVincularProveedorHerramientaModal(id) {
        if (!id) return;
        var state = _getState();
        var lista = state.herramientas || [];
        var h = lista.find(function (x) { return String(x.id) === String(id); });
        if (!h) { _toast('⚠️ Herramienta no encontrada', 'warning'); return; }

        var proveedoresList = state.proveedores || [];
        var yaVinculados = new Set(_getProveedoresDeHerramienta(h));

        if (!proveedoresList.length) {
            _showModal(''
                + '<div class="p-5">'
                +   '<h3 class="text-lg font-bold mb-4">🔗 Vincular Proveedor</h3>'
                +   '<p class="text-sm text-slate-600 mb-4">No hay proveedores registrados. Crea uno primero en la pestaña <b>Proveedores</b>.</p>'
                +   '<div class="text-right">'
                +     '<button onclick="closeModal()" class="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded">Cerrar</button>'
                +   '</div>'
                + '</div>'
            );
            return;
        }

        _showModal(''
            + '<form onsubmit="guardarVinculosProveedorHerramienta(event, \'' + _escape(id) + '\')" class="p-5 max-h-[90vh] overflow-y-auto">'
            +   '<h3 class="text-lg font-bold mb-2">🔗 Vincular Proveedores</h3>'
            +   '<p class="text-xs text-slate-500 mb-3">Herramienta: <b>' + _escape(h.nombre || '') + '</b></p>'
            +   '<div class="space-y-1 max-h-80 overflow-y-auto border rounded p-2">'
            +     proveedoresList.map(function (p) {
                    return '<label class="permiso-checkbox">'
                        + '<input type="checkbox" name="proveedores" value="' + _escape(p.id) + '" '
                        + (yaVinculados.has(String(p.id)) ? 'checked' : '') + '>'
                        + '<span>' + _escape(p.nombre || 'Proveedor')
                        + (p.vendedor ? ' <span class="text-xs text-slate-400">— ' + _escape(p.vendedor) + '</span>' : '')
                        + '</span>'
                        + '</label>';
                }).join('')
            +   '</div>'
            +   '<div class="mt-5 flex justify-end gap-2">'
            +     '<button type="button" onclick="closeModal()" class="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded">Cancelar</button>'
            +     '<button type="submit" class="px-4 py-2 text-sm bg-amber-500 text-white rounded">Guardar Vínculos</button>'
            +   '</div>'
            + '</form>'
        );
    }

    function guardarVinculosProveedorHerramienta(e, id) {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        var state = _getState();
        var h = (state.herramientas || []).find(function (x) { return String(x.id) === String(id); });
        if (!h) { _toast('⚠️ Herramienta no encontrada', 'warning'); return; }

        var form = e && e.target ? e.target : null;
        if (!form) return;

        var seleccionados = Array.prototype.slice
            .call(form.querySelectorAll('input[name="proveedores"]:checked'))
            .map(function (inp) { return String(inp.value); })
            .filter(Boolean);

        _setProveedoresDeHerramienta(h, seleccionados);

        _persistir();
        renderHerramientas();
        _closeModal();
        _toast('✅ ' + seleccionados.length + ' proveedor(es) vinculado(s)', 'success');
    }

    function quitarVinculoProveedorHerramienta(herramientaId, proveedorId) {
        if (!herramientaId || !proveedorId) return;
        var state = _getState();
        var h = (state.herramientas || []).find(function (x) { return String(x.id) === String(herramientaId); });
        if (!h) return;

        var actuales = _getProveedoresDeHerramienta(h).filter(function (pid) {
            return String(pid) !== String(proveedorId);
        });
        _setProveedoresDeHerramienta(h, actuales);

        _persistir();
        renderHerramientas();
        _toast('🔗 Vínculo eliminado', 'info');
    }

    // ==================== AGREGAR AL CARRITO ====================
    function agregarHerramientaAlCarrito(herramientaId) {
        if (!herramientaId) return;
        var state = _getState();
        var h = (state.herramientas || []).find(function (x) { return String(x.id) === String(herramientaId); });
        if (!h) { _toast('⚠️ Herramienta no encontrada', 'warning'); return; }

        var vinculados = _getProveedoresDeHerramienta(h);

        if (vinculados.length === 0) {
            _toast('⚠️ Esta herramienta no tiene proveedor vinculado', 'warning');
            openVincularProveedorHerramientaModal(herramientaId);
            return;
        }

        if (vinculados.length === 1) {
            _addAlCarritoDeProveedor(h, vinculados[0]);
            return;
        }

        // Varios proveedores: preguntar a cuál enviar
        var proveedoresList = state.proveedores || [];
        _showModal(''
            + '<div class="p-5">'
            +   '<h3 class="text-lg font-bold mb-2">🛒 ¿A qué proveedor?</h3>'
            +   '<p class="text-xs text-slate-500 mb-3">Herramienta: <b>' + _escape(h.nombre || '') + '</b></p>'
            +   '<div class="space-y-2">'
            +     vinculados.map(function (pid) {
                    var prov = proveedoresList.find(function (p) { return String(p.id) === String(pid); });
                    var nombre = prov ? (prov.nombre || 'Proveedor') : ('#' + pid);
                    return '<button onclick="agregarHerramientaAlCarritoDeProveedor(\'' + _escape(h.id) + '\',\'' + _escape(pid) + '\')" '
                        + 'class="w-full text-left p-3 bg-slate-50 hover:bg-slate-100 rounded border">'
                        + '<p class="font-medium text-slate-800">🔗 ' + _escape(nombre) + '</p>'
                        + '</button>';
                }).join('')
            +   '</div>'
            +   '<div class="mt-4 text-right">'
            +     '<button onclick="closeModal()" class="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded">Cancelar</button>'
            +   '</div>'
            + '</div>'
        );
    }

    function agregarHerramientaAlCarritoDeProveedor(herramientaId, proveedorId) {
        if (!herramientaId || !proveedorId) return;
        var state = _getState();
        var h = (state.herramientas || []).find(function (x) { return String(x.id) === String(herramientaId); });
        if (!h) return;

        _addAlCarritoDeProveedor(h, proveedorId);
        _closeModal();
    }

    function _addAlCarritoDeProveedor(herramienta, proveedorId) {
        var state = _getState();
        if (!state.carritoCompras || typeof state.carritoCompras !== 'object') state.carritoCompras = {};
        var pid = String(proveedorId);
        if (!Array.isArray(state.carritoCompras[pid])) state.carritoCompras[pid] = [];

        var existente = state.carritoCompras[pid].find(function (it) {
            return String(it.herramientaId) === String(herramienta.id);
        });
        if (existente) {
            existente.cantidad = Number(existente.cantidad || 0) + 1;
            if (herramienta.link) existente.link = herramienta.link;
        } else {
            state.carritoCompras[pid].push({
                herramientaId: herramienta.id,
                materialId: null, // marca: ítem de herramienta
                nombre: herramienta.nombre || 'Herramienta',
                referencia: herramienta.tipo || '',
                link: herramienta.link || '',
                cantidad: 1,
                costo: 0
            });
        }

        _persistir();
        if (typeof window.renderCarritoCompras === 'function') {
            try { window.renderCarritoCompras(); } catch (e) { console.warn(e); }
        }
        _toast('🛒 Agregada al carrito del proveedor', 'success');
    }

    // ==================== EXPOSICIÓN GLOBAL ====================
    var exports = {
        renderHerramientas: renderHerramientas,
        openHerramientaModal: openHerramientaModal,
        guardarHerramienta: guardarHerramienta,
        eliminarHerramienta: eliminarHerramienta,
        openVincularProveedorHerramientaModal: openVincularProveedorHerramientaModal,
        guardarVinculosProveedorHerramienta: guardarVinculosProveedorHerramienta,
        quitarVinculoProveedorHerramienta: quitarVinculoProveedorHerramienta,
        agregarHerramientaAlCarrito: agregarHerramientaAlCarrito,
        agregarHerramientaAlCarritoDeProveedor: agregarHerramientaAlCarritoDeProveedor,
        normalizarLinkHerramienta: _normalizarLink
    };
    Object.keys(exports).forEach(function (k) {
        if (typeof window[k] !== 'function') {
            window[k] = exports[k];
        } else {
            console.log('[herramientas] window.' + k + ' ya existía; se respeta.');
        }
    });

    // Alias de compatibilidad: si el HTML viejo usa saveHerramienta(...)
    if (typeof window.saveHerramienta !== 'function') {
        window.saveHerramienta = guardarHerramienta;
    }

    // ==================== INICIALIZACIÓN DEFENSIVA ====================
    function _bootstrap() {
        try {
            var tabHerr = document.getElementById('tab-herramientas');
            var isVisible = tabHerr && !tabHerr.classList.contains('hidden');
            if (isVisible) renderHerramientas();
        } catch (e) {
            console.warn('[herramientas] bootstrap warn:', e);
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', _bootstrap);
    } else {
        _bootstrap();
    }

    console.log('[herramientas.js] Módulo Herramientas v1.1 cargado correctamente.');
})();