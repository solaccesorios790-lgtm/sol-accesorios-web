/* ============================================================
   MÓDULO HERRAMIENTAS - SISTEMA DE GESTIÓN INTEGRAL (SGI)
   Archivo: gestion-integral/js/herramientas.js
   v1.0 - Extraído de sgi.js v5.2

   Responsabilidades:
   - Render de la grilla de herramientas (activas)
   - Crear / editar / eliminar herramienta (nombre, tipo, estado)

   REGLAS DE COEXISTENCIA CON sgi.js:
   - NO redeclara appState, showToast, showModal, closeModal,
     saveToLocalStorage, escapeHtml, generarId.
   - Usa helpers defensivos y fallbacks si el DOM o el núcleo
     no están listos.
   - Expone en window las funciones del módulo (renderHerramientas,
     openHerramientaModal, guardarHerramienta, eliminarHerramienta)
     y un alias `saveHerramienta` para compatibilidad con el HTML
     o código previo de sgi.js.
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
            return window.appState;
        }
        console.warn('[herramientas] appState no disponible; usando objeto temporal.');
        if (!window.appState) window.appState = {};
        if (!Array.isArray(window.appState.herramientas)) window.appState.herramientas = [];
        return window.appState;
    }

    // ==================== RENDER HERRAMIENTAS ====================
    function renderHerramientas() {
        var cont = document.getElementById('herramientasContainer');
        if (!cont) return;

        var state = _getState();
        var lista = state.herramientas || [];

        if (!lista.length) {
            cont.innerHTML = '<div class="proveedor-empty">Sin herramientas</div>';
            return;
        }

        cont.innerHTML = lista.map(function (h) {
            if (!h || typeof h !== 'object') return '';
            return ''
                + '<div class="usuario-card">'
                +   '<p class="font-semibold text-slate-800 mb-1">' + _escape(h.nombre || 'Herramienta') + '</p>'
                +   '<p class="text-xs text-slate-500 mb-2">' + _escape(h.tipo || '') + '</p>'
                +   '<p class="text-xs text-slate-700 mb-2">Estado: ' + _escape(h.estado || 'disponible') + '</p>'
                +   '<div class="flex gap-2">'
                +     '<button onclick="openHerramientaModal(\'' + _escape(h.id) + '\')" class="text-xs bg-slate-200 px-2 py-1 rounded" title="Editar">✏️</button>'
                +     '<button onclick="eliminarHerramienta(\'' + _escape(h.id) + '\')" class="text-xs bg-red-100 text-red-600 px-2 py-1 rounded" title="Eliminar">🗑️</button>'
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
            + '<form onsubmit="guardarHerramienta(event, \'' + (id || '') + '\')" class="p-5">'
            +   '<h3 class="text-lg font-bold mb-4">' + (id ? '✏️ Editar' : '➕ Nueva') + ' Herramienta</h3>'
            +   '<div class="space-y-3">'
            +     '<input type="text" name="nombre" required placeholder="Nombre" value="' + _escape(h && h.nombre || '') + '" class="w-full border rounded p-2 text-sm">'
            +     '<input type="text" name="tipo" placeholder="Tipo" value="' + _escape(h && h.tipo || '') + '" class="w-full border rounded p-2 text-sm">'
            +     '<input type="text" name="estado" placeholder="Estado" value="' + _escape(h && h.estado || 'disponible') + '" class="w-full border rounded p-2 text-sm">'
            +   '</div>'
            +   '<div class="mt-5 flex justify-end gap-2">'
            +     '<button type="button" onclick="closeModal()" class="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded">Cancelar</button>'
            +     '<button type="submit" class="px-4 py-2 text-sm bg-herramienta text-white rounded">Guardar</button>'
            +   '</div>'
            + '</form>'
        );
    }

    // ==================== GUARDAR HERRAMIENTA ====================
    /**
     * Renombrada de `saveHerramienta` (en sgi.js) a `guardarHerramienta`.
     * Se expone también `window.saveHerramienta` (solo si no existe) para
     * compatibilidad con HTML/JS previos que usen `onsubmit="saveHerramienta(...)"`.
     */
    function guardarHerramienta(e, id) {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();

        var state = _getState();
        var form = e && e.target ? e.target : null;
        if (!form) return;

        var data = Object.fromEntries(new FormData(form).entries());

        var payload = {
            nombre: (data.nombre || '').trim(),
            tipo: (data.tipo || '').trim(),
            estado: (data.estado || '').trim() || 'disponible'
        };

        if (!payload.nombre) {
            _toast('⚠️ El nombre es obligatorio', 'warning');
            return;
        }

        if (id) {
            var h = (state.herramientas || []).find(function (x) { return String(x.id) === String(id); });
            if (h) {
                Object.assign(h, payload);
                h.updatedAt = Date.now();
            }
        } else {
            state.herramientas.push({
                id: _generarId('herr'),
                nombre: payload.nombre,
                tipo: payload.tipo,
                estado: payload.estado,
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

        _persistir();
        renderHerramientas();
    }

    // ==================== EXPOSICIÓN GLOBAL ====================
    // Solo exponemos si NO existen ya en window (permite cargar en cualquier orden).
    var exports = {
        renderHerramientas: renderHerramientas,
        openHerramientaModal: openHerramientaModal,
        guardarHerramienta: guardarHerramienta,
        eliminarHerramienta: eliminarHerramienta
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

    console.log('[herramientas.js] Módulo Herramientas cargado correctamente.');
})();