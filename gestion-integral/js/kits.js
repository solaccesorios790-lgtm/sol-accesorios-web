/* ============================================================
   MÓDULO KITS - SISTEMA DE GESTIÓN INTEGRAL (SGI)
   Archivo: gestion-integral/js/kits.js
   v1.0 - Extraído de sgi.js v5.2

   Responsabilidades:
   - Render de la tabla de kits (nombre, teléfono, descripción,
     estado como <select>, WhatsApp, tarea, acciones editar/eliminar).
   - Cambio de estado del kit (updateKitEstado) persistiendo en appState.
   - Crear / editar / eliminar kit.

   REGLAS DE COEXISTENCIA CON sgi.js:
   - NO redeclara appState, showToast, showModal, closeModal,
     saveToLocalStorage, escapeHtml, generarId, DEFINITIONS.
   - Lee DEFINITIONS.kits de window.DEFINITIONS si existe; si no,
     usa un fallback local con la misma lista de estados.
   - Delega enviarWhatsApp y sendToDailyTasks al núcleo si existen.
   - Expone en window las funciones del módulo (renderKits,
     updateKitEstado, openKitModal, guardarKit, eliminarKit) y un
     alias `saveKit` para compatibilidad con el HTML o código
     previo de sgi.js.
   ============================================================ */

(function () {
    'use strict';

    // ==================== FALLBACKS LOCALES ====================
    // Copia local de los estados de kit, para usarse si DEFINITIONS
    // de sgi.js aún no está disponible (orden de carga defensivo).
    var _ESTADOS_KITS_FALLBACK = [
        'a la espera de material',
        'kit en preparacion',
        'empuñadura en proceso de fabricación',
        'empuñadura fabricada',
        'kit enviado',
        'kit recibido'
    ];

    // ==================== HELPERS DEFENSIVOS ====================

    function _toast(msg, tipo) {
        if (typeof window.showToast === 'function') return window.showToast(msg, tipo);
        console.log('[kits/toast]', tipo || 'info', msg);
    }

    function _escape(str) {
        if (typeof window.escapeHtml === 'function') return window.escapeHtml(str);
        if (str === null || str === undefined) return '';
        return String(str)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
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
            if (!Array.isArray(window.appState.kits)) window.appState.kits = [];
            return window.appState;
        }
        console.warn('[kits] appState no disponible; usando objeto temporal.');
        if (!window.appState) window.appState = {};
        if (!Array.isArray(window.appState.kits)) window.appState.kits = [];
        return window.appState;
    }

    /**
     * Devuelve la lista de estados de kits disponible.
     * Prioriza window.DEFINITIONS.kits (fuente del núcleo); si no,
     * usa el fallback local.
     */
    function _estadosKits() {
        if (window.DEFINITIONS && Array.isArray(window.DEFINITIONS.kits)) {
            return window.DEFINITIONS.kits;
        }
        return _ESTADOS_KITS_FALLBACK;
    }

    // ==================== RENDER KITS ====================
    function renderKits() {
        var tbody = document.getElementById('kitsTableBody');
        if (!tbody) return;

        var state = _getState();
        var lista = state.kits || [];
        var estados = _estadosKits();

        if (!lista.length) {
            tbody.innerHTML = '<tr><td colspan="8" class="text-center py-8 text-slate-400">Sin kits</td></tr>';
            return;
        }

        tbody.innerHTML = lista.map(function (k, i) {
            if (!k || typeof k !== 'object') return '';

            // Selector de estado
            var selectEstado = '<select onchange="updateKitEstado(\'' + _escape(k.id) + '\', this.value)" class="text-xs border rounded p-1">'
                + estados.map(function (s) {
                    return '<option ' + (k.estado === s ? 'selected' : '') + ' value="' + _escape(s) + '">' + _escape(s) + '</option>';
                }).join('')
                + '</select>';

            // Botón WhatsApp (delega en el núcleo si existe)
            var btnWhatsApp = (k.telefono && typeof window.enviarWhatsApp === 'function')
                ? '<button onclick="enviarWhatsApp(\'' + _escape(k.telefono) + '\',\'Hola ' + _escape(k.nombre) + '\')" class="text-whatsapp" title="Enviar WhatsApp">💬</button>'
                : (k.telefono ? '<span class="text-slate-400" title="WhatsApp no disponible">💬</span>' : '-');

            // Botón tarea (delega en sendToDailyTasks del núcleo si existe)
            var btnTarea = (typeof window.sendToDailyTasks === 'function')
                ? '<button onclick="sendToDailyTasks(\'kits\',\'' + _escape(k.id) + '\',\'' + _escape(k.nombre) + '\')" class="text-slate-400 hover:text-primary" title="Enviar a Tareas">➕</button>'
                : '<span class="text-slate-400" title="Tareas no disponible">➕</span>';

            return ''
                + '<tr>'
                +   '<td class="px-4 py-3 text-xs text-slate-500">#' + (i + 1) + '</td>'
                +   '<td class="px-4 py-3 font-medium">' + _escape(k.nombre || '') + '</td>'
                +   '<td class="px-4 py-3 text-xs">' + _escape(k.telefono || '') + '</td>'
                +   '<td class="px-4 py-3 text-xs">' + _escape(k.descripcion || '') + '</td>'
                +   '<td class="px-4 py-3">' + selectEstado + '</td>'
                +   '<td class="px-4 py-3 text-center">' + btnWhatsApp + '</td>'
                +   '<td class="px-4 py-3 text-center">' + btnTarea + '</td>'
                +   '<td class="px-4 py-3 text-center whitespace-nowrap">'
                +     '<button onclick="openKitModal(\'' + _escape(k.id) + '\')" class="text-slate-400 hover:text-primary p-1" title="Editar">✏️</button>'
                +     '<button onclick="eliminarKit(\'' + _escape(k.id) + '\')" class="text-slate-400 hover:text-danger p-1" title="Eliminar">🗑️</button>'
                +   '</td>'
                + '</tr>';
        }).join('');
    }

    // ==================== CAMBIO DE ESTADO ====================
    function updateKitEstado(id, estado) {
        var state = _getState();
        var k = (state.kits || []).find(function (x) { return String(x.id) === String(id); });
        if (!k) return;

        // Validar contra los estados permitidos (sin romper si el estado
        // ya no está en la lista: se acepta igual porque viene del <select>)
        var estados = _estadosKits();
        if (estados.indexOf(estado) < 0) {
            _toast('⚠️ Estado de kit no válido', 'warning');
            renderKits();
            return;
        }

        k.estado = estado;
        k.updatedAt = Date.now();

        _persistir();
        renderKits();
    }

    // ==================== MODAL CREAR / EDITAR KIT ====================
    function openKitModal(id) {
        var state = _getState();
        var k = id
            ? (state.kits || []).find(function (x) { return String(x.id) === String(id); })
            : null;

        _showModal(''
            + '<form onsubmit="guardarKit(event, \'' + (id || '') + '\')" class="p-5">'
            +   '<h3 class="text-lg font-bold mb-4">' + (id ? '✏️ Editar' : '➕ Nuevo') + ' Kit</h3>'
            +   '<div class="space-y-3">'
            +     '<input type="text" name="nombre" required placeholder="Nombre" value="' + _escape(k && k.nombre || '') + '" class="w-full border rounded p-2 text-sm">'
            +     '<input type="text" name="telefono" placeholder="Teléfono" value="' + _escape(k && k.telefono || '') + '" class="w-full border rounded p-2 text-sm">'
            +     '<input type="text" name="descripcion" placeholder="Descripción" value="' + _escape(k && k.descripcion || '') + '" class="w-full border rounded p-2 text-sm">'
            +   '</div>'
            +   '<div class="mt-5 flex justify-end gap-2">'
            +     '<button type="button" onclick="closeModal()" class="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded">Cancelar</button>'
            +     '<button type="submit" class="px-4 py-2 text-sm bg-primary text-white rounded">Guardar</button>'
            +   '</div>'
            + '</form>'
        );
    }

    // ==================== GUARDAR KIT ====================
    /**
     * Renombrada de `saveKit` (en sgi.js) a `guardarKit`.
     * Se expone también `window.saveKit` (solo si no existe) para
     * compatibilidad con HTML/JS previos que usen `onsubmit="saveKit(...)"`.
     *
     * En modo edición NO se toca `estado` (el cambio de estado se hace
     * con `updateKitEstado` desde la tabla). Al crear, se asigna el
     * primer estado por defecto (mismo comportamiento que sgi.js).
     */
    function guardarKit(e, id) {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();

        var state = _getState();
        var form = e && e.target ? e.target : null;
        if (!form) return;

        var data = Object.fromEntries(new FormData(form).entries());

        var payload = {
            nombre: (data.nombre || '').trim(),
            telefono: (data.telefono || '').trim(),
            descripcion: (data.descripcion || '').trim()
        };

        if (!payload.nombre) {
            _toast('⚠️ El nombre es obligatorio', 'warning');
            return;
        }

        if (id) {
            var k = (state.kits || []).find(function (x) { return String(x.id) === String(id); });
            if (k) {
                k.nombre = payload.nombre;
                k.telefono = payload.telefono;
                k.descripcion = payload.descripcion;
                k.updatedAt = Date.now();
                // NO se toca `estado` aquí (se cambia desde updateKitEstado).
            }
        } else {
            var estados = _estadosKits();
            state.kits.push({
                id: _generarId('kit'),
                estado: estados[0],
                nombre: payload.nombre,
                telefono: payload.telefono,
                descripcion: payload.descripcion,
                createdAt: Date.now()
            });
        }

        _persistir();
        renderKits();
        _closeModal();
        _toast('✅ Kit guardado', 'success');
    }

    // ==================== ELIMINAR KIT ====================
    function eliminarKit(id) {
        if (!id) return;
        if (!confirm('¿Eliminar kit?')) return;

        var state = _getState();
        state.kits = (state.kits || []).filter(function (x) {
            return String(x.id) !== String(id);
        });

        _persistir();
        renderKits();
    }

    // ==================== EXPOSICIÓN GLOBAL ====================
    // Solo exponemos si NO existen ya en window (permite cargar en cualquier orden).
    var exports = {
        renderKits: renderKits,
        updateKitEstado: updateKitEstado,
        openKitModal: openKitModal,
        guardarKit: guardarKit,
        eliminarKit: eliminarKit
    };
    Object.keys(exports).forEach(function (k) {
        if (typeof window[k] !== 'function') {
            window[k] = exports[k];
        } else {
            console.log('[kits] window.' + k + ' ya existía; se respeta.');
        }
    });

    // Alias de compatibilidad: si el HTML viejo usa saveKit(...)
    if (typeof window.saveKit !== 'function') {
        window.saveKit = guardarKit;
    }

    // ==================== INICIALIZACIÓN DEFENSIVA ====================
    function _bootstrap() {
        try {
            var tabKits = document.getElementById('tab-kits');
            var isVisible = tabKits && !tabKits.classList.contains('hidden');
            if (isVisible) renderKits();
        } catch (e) {
            console.warn('[kits] bootstrap warn:', e);
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', _bootstrap);
    } else {
        _bootstrap();
    }

    console.log('[kits.js] Módulo Kits cargado correctamente.');
})();