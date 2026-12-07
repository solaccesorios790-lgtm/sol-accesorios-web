/* ============================================================
   MÓDULO MAGWELL / FRESADOS + TACOS + OTROS ACCESORIOS
   Archivo: gestion-integral/js/magwell-fresados-tacos.js
   v1.0 - Extraído/consolidado de sgi.js v5.2

   Pestaña unificada con selector superior de 3 sub-pestañas:
     - Magwell / Fresados  (por defecto al entrar por #tab-fresados)
     - Tacos               (por defecto al entrar por #tab-tacos)
     - Otros Accesorios    (nueva sub-pestaña)

   Todas las sub-pestañas comparten la ESTRUCTURA tipo Fresados:
   - tarjetas/secciones agrupadas por ítem ("arma", "taco", "otro")
   - cada tarjeta contiene items con badges interactivos
     (Diseño / CAM / Listo / no aplica)
   - acciones: agregar, editar, eliminar tarjeta, cambiar estado de item.

   REGLAS DE COEXISTENCIA CON sgi.js:
   - NO redeclara appState, showToast, showModal, closeModal,
     saveToLocalStorage, escapeHtml, formatNumber, generarId.
   - NO toca renderAll, switchTab, renderRifas ni renderConfiguracion.
   - Lee DEFINITIONS.fresados / DEFINITIONS.tacos del núcleo si existe.
   - Al cargar, migra de forma segura appState.tacos y
     appState.otrosAccesorios al formato extendido
     { id, nombre, descripcion, items: [...] } sin perder datos.
   - Expone aliases de compatibilidad (openArmaModal, openTacoModal,
     openDesignModal, renderFresados, renderTacos) sin pisar los que
     ya existan en window (permite cargar en cualquier orden).
   ============================================================ */

(function () {
    'use strict';

    // ==================== CONSTANTES LOCALES ====================
    // Estados compartidos por las 3 sub-pestañas (misma estructura que
    // DEFINITIONS.fresados / DEFINITIONS.tacos en sgi.js).
    var _ESTADOS_FALLBACK = ['Diseño', 'CAM', 'Listo', 'no aplica'];

    // Sub-pestaña activa (persistida en memoria entre navegaciones de pestaña;
    // se reinicia según la pestaña padre al entrar por Fresados o por Tacos).
    var _subpestanaActiva = 'magwell'; // 'magwell' | 'tacos' | 'otros'

    // ==================== HELPERS DEFENSIVOS ====================
    function _toast(msg, tipo) {
        if (typeof window.showToast === 'function') return window.showToast(msg, tipo);
        console.log('[magwell/toast]', tipo || 'info', msg);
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
    function _estados() {
        if (window.DEFINITIONS && Array.isArray(window.DEFINITIONS.fresados)) {
            return window.DEFINITIONS.fresados;
        }
        return _ESTADOS_FALLBACK;
    }
    function _getState() {
        if (typeof window.appState === 'object' && window.appState !== null) {
            if (!Array.isArray(window.appState.armas)) window.appState.armas = [];
            if (!Array.isArray(window.appState.tacos)) window.appState.tacos = [];
            if (!Array.isArray(window.appState.otrosAccesorios)) window.appState.otrosAccesorios = [];
            if (!Array.isArray(window.appState.designs)) window.appState.designs = [];
            return window.appState;
        }
        console.warn('[magwell] appState no disponible; usando objeto temporal.');
        if (!window.appState) window.appState = {};
        if (!Array.isArray(window.appState.armas)) window.appState.armas = [];
        if (!Array.isArray(window.appState.tacos)) window.appState.tacos = [];
        if (!Array.isArray(window.appState.otrosAccesorios)) window.appState.otrosAccesorios = [];
        if (!Array.isArray(window.appState.designs)) window.appState.designs = [];
        return window.appState;
    }

    // ==================== MIGRACIÓN SEGURA ====================
    /**
     * Migra un array de tarjetas (armas / tacos / otrosAccesorios) al
     * formato extendido:
     *   { id, nombre, descripcion, items: [ { id, nombre, estado } ] }
     *
     * - Si el elemento ya tiene `items`, se respeta (y se normalizan items).
     * - Si no tiene `items`, se crea uno con el nombre de la tarjeta y
     *   estado por defecto ('Diseño') para no perder el ítem original.
     * - Preserva el `id`, `nombre`, `descripcion` y cualquier otra clave.
     */
    function _migrarTarjetas(arr) {
        if (!Array.isArray(arr)) return [];
        return arr.map(function (t) {
            if (!t || typeof t !== 'object') return null;
            var copia = Object.assign({}, t);
            if (!Array.isArray(copia.items)) {
                // Migración desde formato antiguo (solo nombre+descripcion)
                copia.items = [{
                    id: _generarId('itm'),
                    nombre: copia.nombre || 'Ítem',
                    estado: _estados()[0] || 'Diseño'
                }];
            } else {
                // Normalizar items existentes
                copia.items = copia.items.map(function (it) {
                    if (!it || typeof it !== 'object') return null;
                    var estado = it.estado;
                    if (_estados().indexOf(estado) < 0) estado = _estados()[0] || 'Diseño';
                    return {
                        id: it.id || _generarId('itm'),
                        nombre: it.nombre || 'Ítem',
                        estado: estado
                    };
                }).filter(Boolean);
            }
            if (!copia.id) copia.id = _generarId('card');
            if (!copia.nombre) copia.nombre = 'Sin nombre';
            if (typeof copia.descripcion !== 'string') copia.descripcion = '';
            return copia;
        }).filter(Boolean);
    }

    function _migrarTodo() {
        var st = _getState();
        st.armas = _migrarTarjetas(st.armas);
        st.tacos = _migrarTarjetas(st.tacos);
        st.otrosAccesorios = _migrarTarjetas(st.otrosAccesorios);
        // La migración no persiste automáticamente: se hará al primer cambio real
        // para no ensuciar localStorage solo por cargar el módulo.
    }

    // ==================== HELPERS DE UI ====================
    function _badgeClase(estado) {
        switch (estado) {
            case 'Diseño':    return 'diseno';
            case 'CAM':       return 'cam';
            case 'Listo':     return 'listo';
            case 'no aplica': return 'noaplica';
            default:          return 'cam';
        }
    }

    function _tarjetaHtml(tarjeta, grupoKey) {
        // grupoKey: 'armas' | 'tacos' | 'otrosAccesorios'
        if (!tarjeta || typeof tarjeta !== 'object') return '';
        var estados = _estados();
        var itemsHtml = (tarjeta.items || []).map(function (it) {
            var badge = '';
            estados.forEach(function (e) {
                badge += '<button type="button" '
                    + 'onclick="cambiarEstadoItem(\'' + grupoKey + '\',\'' + _escape(tarjeta.id) + '\',\'' + _escape(it.id) + '\',\'' + _escape(e) + '\')" '
                    + 'class="estado-badge ' + _badgeClase(e) + ' ' + (it.estado === e ? '' : 'opacity-50') + '" '
                    + 'title="Cambiar a ' + _escape(e) + '">' + _escape(e) + '</button>';
            });
            var acciones = grupoKey === 'armas'
                ? '<button type="button" onclick="openDesignItemModal(\'' + _escape(tarjeta.id) + '\',\'' + _escape(it.id) + '\')" class="text-xs bg-slate-200 px-2 py-1 rounded" title="Editar ítem">✏️</button>'
                : '';
            return ''
                + '<div class="producto-item" style="align-items:flex-start;">'
                +   '<div class="flex-1 min-w-0">'
                +     '<div class="font-medium text-slate-700">' + _escape(it.nombre || '') + '</div>'
                +     '<div class="flex flex-wrap gap-1 mt-1">' + badge + '</div>'
                +   '</div>'
                +   (acciones ? '<div class="flex-shrink-0 ml-2">' + acciones + '</div>' : '')
                + '</div>';
        }).join('');

        return ''
            + '<div class="maquina-card mb-3" data-grupo="' + grupoKey + '" data-id="' + _escape(tarjeta.id) + '">'
            +   '<div class="maquina-header" onclick="toggleTarjeta(\'' + grupoKey + '\',\'' + _escape(tarjeta.id) + '\')">'
            +     '<div class="flex items-center gap-3">'
            +       '<span class="text-lg">' + (grupoKey === 'armas' ? '🔫' : grupoKey === 'tacos' ? '⚔️' : '🧩') + '</span>'
            +       '<div>'
            +         '<p class="font-semibold text-slate-800">' + _escape(tarjeta.nombre || 'Sin nombre') + '</p>'
            +         '<p class="text-xs text-slate-500">' + _escape(tarjeta.descripcion || '') + '</p>'
            +       '</div>'
            +     '</div>'
            +     '<div class="proveedor-acciones">'
            +       '<button onclick="event.stopPropagation();openTarjetaModal(\'' + grupoKey + '\',\'' + _escape(tarjeta.id) + '\')" title="Editar">✏️</button>'
            +       '<button class="danger" onclick="event.stopPropagation();eliminarTarjeta(\'' + grupoKey + '\',\'' + _escape(tarjeta.id) + '\')" title="Eliminar">🗑️</button>'
            +     '</div>'
            +   '</div>'
            +   '<div class="maquina-body">'
            +     '<div class="proveedor-seccion">'
            +       '<h4>Ítems <button type="button" onclick="openAddItemModal(\'' + grupoKey + '\',\'' + _escape(tarjeta.id) + '\')" class="text-xs bg-primary text-white px-2 py-0.5 rounded">+ Añadir</button></h4>'
            +       (itemsHtml || '<p class="text-xs text-slate-400">Sin ítems</p>')
            +     '</div>'
            +   '</div>'
            + '</div>';
    }

    function _renderGrupo(grupoKey, contenedorId) {
        var st = _getState();
        var cont = document.getElementById(contenedorId);
        if (!cont) return;
        var lista = st[grupoKey] || [];
        cont.innerHTML = lista.length
            ? lista.map(function (t) { return _tarjetaHtml(t, grupoKey); }).join('')
            : '<div class="proveedor-empty">Sin registros. Usa "Añadir" para crear el primero.</div>';
    }

    // ==================== SELECTOR SUPERIOR DE SUB-PESTAÑAS ====================
    function _selectorHtml() {
        var tabs = [
            { id: 'magwell', icon: '🔫', label: 'Magwell' },
            { id: 'tacos',   icon: '⚔️', label: 'Tacos' },
            { id: 'otros',   icon: '🧩', label: 'Otros Accesorios' }
        ];
        return ''
            + '<div class="flex gap-2 mb-4 flex-wrap" id="subTabsMagwell">'
            +   tabs.map(function (t) {
                    var activo = _subpestanaActiva === t.id;
                    return '<button type="button" '
                        + 'onclick="cambiarSubpestanaFresados(\'' + t.id + '\')" '
                        + 'class="division-btn ' + (activo ? 'active' : '') + '">'
                        +   t.icon + ' ' + t.label
                        + '</button>';
                }).join('')
            + '</div>';
    }

    function _renderContenidoPorSubpestana(contenedorId) {
        if (_subpestanaActiva === 'magwell') {
            _renderGrupo('armas', contenedorId);
        } else if (_subpestanaActiva === 'tacos') {
            _renderGrupo('tacos', contenedorId);
        } else {
            _renderGrupo('otrosAccesorios', contenedorId);
        }
    }

    function _renderUnificadoEn(contenedorId) {
        var cont = document.getElementById(contenedorId);
        if (!cont) return;
        cont.innerHTML = ''
            + _selectorHtml()
            + '<div id="' + contenedorId + '-items"></div>';
        _renderContenidoPorSubpestana(contenedorId + '-items');
    }

    /**
     * Cambia la sub-pestaña activa y refresca ambas vistas unificadas.
     * @param {string} sub 'magwell' | 'tacos' | 'otros'
     */
    function cambiarSubpestanaFresados(sub) {
        if (['magwell', 'tacos', 'otros'].indexOf(sub) < 0) return;
        _subpestanaActiva = sub;
        // Actualizar botones y contenido en ambos contenedores unificados
        var selectores = document.querySelectorAll('#subTabsMagwell button');
        selectores.forEach(function (btn) {
            var etiqueta = btn.textContent || '';
            var esActivo = (sub === 'magwell' && etiqueta.indexOf('Magwell') >= 0)
                || (sub === 'tacos'   && etiqueta.indexOf('Tacos') >= 0)
                || (sub === 'otros'   && etiqueta.indexOf('Otros') >= 0);
            btn.classList.toggle('active', esActivo);
        });
        _renderContenidoPorSubpestana('armasListContainer-items');
        _renderContenidoPorSubpestana('tacosContainer-items');
    }

    // ==================== RENDERS EXPUESTOS ====================
    // renderFresados / renderTacos se siguen usando desde switchTab y renderAll
    // de sgi.js. Ambos dibujan el selector unificado y el contenido de la
    // sub-pestaña activa (Magwell / Tacos / Otros).

    function renderFresados() {
        // Al entrar por #tab-fresados, forzamos la sub-pestaña Magwell SOLO
        // si aún no hay una activa; si ya había una, se respeta.
        if (!_subpestanaActiva || _subpestanaActiva === 'tacos') {
            // Si vienes de Fresados y no estás en Magwell, arrancamos en Magwell
            // (comportamiento esperado por el usuario al pulsar "Magwell Fresados").
            _subpestanaActiva = 'magwell';
        }
        _renderUnificadoEn('armasListContainer');
    }

    function renderTacos() {
        // Al entrar por #tab-tacos, forzamos la sub-pestaña Tacos.
        _subpestanaActiva = 'tacos';
        _renderUnificadoEn('tacosContainer');
    }

    function renderOtrosAccesorios() {
        _subpestanaActiva = 'otros';
        // Si hay contenedor unificado visible (tacos), re-render alli mismo
        if (document.getElementById('tacosContainer')) {
            _renderUnificadoEn('tacosContainer');
        } else if (document.getElementById('armasListContainer')) {
            _renderUnificadoEn('armasListContainer');
        }
    }

    // ==================== ACCIONES SOBRE TARJETAS E ÍTEMS ====================
    function toggleTarjeta(grupoKey, cardId) {
        var card = document.querySelector('.maquina-card[data-grupo="' + grupoKey + '"][data-id="' + cardId + '"]');
        if (card) card.classList.toggle('expanded');
    }

    function cambiarEstadoItem(grupoKey, cardId, itemId, estado) {
        var estados = _estados();
        if (estados.indexOf(estado) < 0) { _toast('⚠️ Estado no válido', 'warning'); return; }
        var st = _getState();
        var lista = st[grupoKey] || [];
        var tarjeta = lista.find(function (t) { return String(t.id) === String(cardId); });
        if (!tarjeta) return;
        var item = (tarjeta.items || []).find(function (i) { return String(i.id) === String(itemId); });
        if (!item) return;
        item.estado = estado;
        tarjeta.updatedAt = Date.now();
        _persistir();
        _refrescarVistaActiva();
    }

    function _refrescarVistaActiva() {
        if (document.getElementById('armasListContainer-items')) {
            _renderContenidoPorSubpestana('armasListContainer-items');
        }
        if (document.getElementById('tacosContainer-items')) {
            _renderContenidoPorSubpestana('tacosContainer-items');
        }
    }

    // ==================== MODAL TARJETA (arma / taco / otro) ====================
    /**
     * Crea o edita una TARJETA de cualquier grupo (armas / tacos / otrosAccesorios).
     * Misma UI para las 3 sub-pestañas.
     */
    function openTarjetaModal(grupoKey, cardId) {
        var st = _getState();
        var lista = st[grupoKey] || [];
        var tarjeta = cardId
            ? lista.find(function (t) { return String(t.id) === String(cardId); })
            : null;

        var tituloGrupo = grupoKey === 'armas' ? 'Arma / Magwell'
            : grupoKey === 'tacos' ? 'Accesorio Táctico'
            : 'Otro Accesorio';

        _showModal(''
            + '<form onsubmit="guardarTarjeta(event,\'' + grupoKey + '\',\'' + (cardId || '') + '\')" class="p-5">'
            +   '<h3 class="text-lg font-bold mb-4">' + (cardId ? '✏️ Editar' : '➕ Nuevo') + ' ' + tituloGrupo + '</h3>'
            +   '<div class="space-y-3">'
            +     '<input type="text" name="nombre" required placeholder="Nombre" value="' + _escape(tarjeta && tarjeta.nombre || '') + '" class="w-full border rounded p-2 text-sm">'
            +     '<input type="text" name="descripcion" placeholder="Descripción" value="' + _escape(tarjeta && tarjeta.descripcion || '') + '" class="w-full border rounded p-2 text-sm">'
            +   '</div>'
            +   '<div class="mt-5 flex justify-end gap-2">'
            +     '<button type="button" onclick="closeModal()" class="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded">Cancelar</button>'
            +     '<button type="submit" class="px-4 py-2 text-sm bg-primary text-white rounded">Guardar</button>'
            +   '</div>'
            + '</form>'
        );
    }

    function guardarTarjeta(e, grupoKey, cardId) {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        var st = _getState();
        if (!Array.isArray(st[grupoKey])) st[grupoKey] = [];
        var form = e && e.target ? e.target : null;
        if (!form) return;
        var data = Object.fromEntries(new FormData(form).entries());
        var nombre = (data.nombre || '').trim();
        var descripcion = (data.descripcion || '').trim();
        if (!nombre) { _toast('⚠️ El nombre es obligatorio', 'warning'); return; }

        if (cardId) {
            var tarjeta = st[grupoKey].find(function (t) { return String(t.id) === String(cardId); });
            if (tarjeta) {
                tarjeta.nombre = nombre;
                tarjeta.descripcion = descripcion;
                tarjeta.updatedAt = Date.now();
            }
        } else {
            st[grupoKey].push({
                id: _generarId('card'),
                nombre: nombre,
                descripcion: descripcion,
                items: [{
                    id: _generarId('itm'),
                    nombre: nombre,
                    estado: _estados()[0] || 'Diseño'
                }],
                createdAt: Date.now()
            });
        }

        _persistir();
        _refrescarVistaActiva();
        _closeModal();
        _toast('✅ Guardado', 'success');
    }

    function eliminarTarjeta(grupoKey, cardId) {
        if (!confirm('¿Eliminar este registro?')) return;
        var st = _getState();
        st[grupoKey] = (st[grupoKey] || []).filter(function (t) {
            return String(t.id) !== String(cardId);
        });
        _persistir();
        _refrescarVistaActiva();
        _toast('Registro eliminado', 'success');
    }

    // ==================== MODAL AÑADIR / EDITAR ÍTEM ====================
    function openAddItemModal(grupoKey, cardId) {
        var st = _getState();
        var tarjeta = (st[grupoKey] || []).find(function (t) { return String(t.id) === String(cardId); });
        if (!tarjeta) return;
        var estados = _estados();

        _showModal(''
            + '<form onsubmit="guardarItemTarjeta(event,\'' + grupoKey + '\',\'' + _escape(cardId) + '\',\'\')" class="p-5">'
            +   '<h3 class="text-lg font-bold mb-4">➕ Añadir ítem</h3>'
            +   '<div class="space-y-3">'
            +     '<input type="text" name="nombre" required placeholder="Nombre del ítem" class="w-full border rounded p-2 text-sm">'
            +     '<select name="estado" class="w-full border rounded p-2 text-sm">'
            +       estados.map(function (e) { return '<option value="' + _escape(e) + '">' + _escape(e) + '</option>'; }).join('')
            +     '</select>'
            +   '</div>'
            +   '<div class="mt-5 flex justify-end gap-2">'
            +     '<button type="button" onclick="closeModal()" class="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded">Cancelar</button>'
            +     '<button type="submit" class="px-4 py-2 text-sm bg-primary text-white rounded">Guardar</button>'
            +   '</div>'
            + '</form>'
        );
    }

    function openDesignItemModal(cardId, itemId) {
        // Alias para editar un ítem dentro de una tarjeta (uso: botón ✏️ de cada ítem).
        // Se comporta igual que openAddItemModal pero precargando datos.
        var st = _getState();
        var tarjeta = (st.armas || []).find(function (t) { return String(t.id) === String(cardId); })
            || (st.tacos || []).find(function (t) { return String(t.id) === String(cardId); })
            || (st.otrosAccesorios || []).find(function (t) { return String(t.id) === String(cardId); });
        if (!tarjeta) return;
        var item = (tarjeta.items || []).find(function (i) { return String(i.id) === String(itemId); });
        if (!item) return;
        var estados = _estados();
        // Determinar grupoKey por pertenencia
        var grupoKey = 'armas';
        if ((st.tacos || []).some(function (t) { return String(t.id) === String(cardId); })) grupoKey = 'tacos';
        else if ((st.otrosAccesorios || []).some(function (t) { return String(t.id) === String(cardId); })) grupoKey = 'otrosAccesorios';

        _showModal(''
            + '<form onsubmit="guardarItemTarjeta(event,\'' + grupoKey + '\',\'' + _escape(cardId) + '\',\'' + _escape(itemId) + '\')" class="p-5">'
            +   '<h3 class="text-lg font-bold mb-4">✏️ Editar ítem</h3>'
            +   '<div class="space-y-3">'
            +     '<input type="text" name="nombre" required placeholder="Nombre del ítem" value="' + _escape(item.nombre || '') + '" class="w-full border rounded p-2 text-sm">'
            +     '<select name="estado" class="w-full border rounded p-2 text-sm">'
            +       estados.map(function (e) { return '<option ' + (item.estado === e ? 'selected' : '') + ' value="' + _escape(e) + '">' + _escape(e) + '</option>'; }).join('')
            +     '</select>'
            +   '</div>'
            +   '<div class="mt-5 flex justify-end gap-2">'
            +     '<button type="button" onclick="closeModal()" class="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded">Cancelar</button>'
            +     '<button type="submit" class="px-4 py-2 text-sm bg-primary text-white rounded">Guardar</button>'
            +   '</div>'
            + '</form>'
        );
    }

    function guardarItemTarjeta(e, grupoKey, cardId, itemId) {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        var st = _getState();
        var tarjeta = (st[grupoKey] || []).find(function (t) { return String(t.id) === String(cardId); });
        if (!tarjeta) return;
        var form = e && e.target ? e.target : null;
        if (!form) return;
        var data = Object.fromEntries(new FormData(form).entries());
        var nombre = (data.nombre || '').trim();
        var estado = data.estado;
        if (!nombre) { _toast('⚠️ El nombre es obligatorio', 'warning'); return; }
        if (_estados().indexOf(estado) < 0) estado = _estados()[0];

        if (itemId) {
            var item = (tarjeta.items || []).find(function (i) { return String(i.id) === String(itemId); });
            if (item) { item.nombre = nombre; item.estado = estado; }
        } else {
            if (!Array.isArray(tarjeta.items)) tarjeta.items = [];
            tarjeta.items.push({
                id: _generarId('itm'),
                nombre: nombre,
                estado: estado
            });
        }
        tarjeta.updatedAt = Date.now();
        _persistir();
        _refrescarVistaActiva();
        _closeModal();
        _toast('✅ Ítem guardado', 'success');
    }

    // ==================== ALIASES DE COMPATIBILIDAD ====================
    // Los nombres usados por el HTML/JS del sgi.js original. Solo se definen
    // si no existen (permite cargar en cualquier orden sin pisar el núcleo).
    var exports = {
        // Renders principales
        renderFresados: renderFresados,
        renderTacos: renderTacos,
        renderOtrosAccesorios: renderOtrosAccesorios,
        cambiarSubpestanaFresados: cambiarSubpestanaFresados,
        // Selector unificado
        subpestanaFresadosActiva: function () { return _subpestanaActiva; },
        // Tarjetas e ítems
        toggleTarjeta: toggleTarjeta,
        openTarjetaModal: openTarjetaModal,
        guardarTarjeta: guardarTarjeta,
        eliminarTarjeta: eliminarTarjeta,
        openAddItemModal: openAddItemModal,
        openDesignItemModal: openDesignItemModal,
        guardarItemTarjeta: guardarItemTarjeta,
        cambiarEstadoItem: cambiarEstadoItem,
        // Aliases legacy (firma original de sgi.js)
        openArmaModal: function (id) { return openTarjetaModal('armas', id); },
        openTacoModal: function (id) { return openTarjetaModal('tacos', id); },
        openOtroAccesorioModal: function (id) { return openTarjetaModal('otrosAccesorios', id); },
        // Los siguientes ya existían en sgi.js para diseños globales. Se
        // mantienen como no-op seguros si nadie los redefine (el núcleo sigue
        // siendo la fuente de verdad de openDesignModal/saveDesign globales).
        openDesignModal: function () { /* delegado al núcleo si existe */ },
        saveDesign: function () { /* delegado al núcleo si existe */ }
    };
    Object.keys(exports).forEach(function (k) {
        if (typeof window[k] !== 'function') {
            window[k] = exports[k];
        }
    });

    // ==================== INICIALIZACIÓN DEFENSIVA ====================
    function _bootstrap() {
        try {
            _migrarTodo();
            // Si la pestaña unificada (Magwell o Tacos) ya está visible, pintarla
            var tabFres = document.getElementById('tab-fresados');
            var tabTacos = document.getElementById('tab-tacos');
            var fresVisible = tabFres && !tabFres.classList.contains('hidden');
            var tacosVisible = tabTacos && !tabTacos.classList.contains('hidden');
            if (fresVisible) {
                _subpestanaActiva = 'magwell';
                _renderUnificadoEn('armasListContainer');
            }
            if (tacosVisible) {
                _subpestanaActiva = 'tacos';
                _renderUnificadoEn('tacosContainer');
            }
        } catch (e) {
            console.warn('[magwell] bootstrap warn:', e);
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', _bootstrap);
    } else {
        _bootstrap();
    }

    console.log('[magwell-fresados-tacos.js] Módulo cargado correctamente. Sub-pestaña activa:', _subpestanaActiva);
})();