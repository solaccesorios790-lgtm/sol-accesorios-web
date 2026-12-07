/* ============================================================
   MÓDULO PROYECTOS - SISTEMA DE GESTIÓN INTEGRAL (SGI)
   Archivo: gestion-integral/js/proyectos.js
   v1.0 - Extraído de sgi.js v5.2

   Responsabilidades:
   - Render de la grilla de proyectos (tarjetas)
   - Crear / editar / eliminar proyecto (nombre, descripción, estado)
   - Cada proyecto muestra un badge de estado (estado-badge cam).

   REGLAS DE COEXISTENCIA CON sgi.js:
   - NO redeclara appState, showToast, showModal, closeModal,
     saveToLocalStorage, escapeHtml, generarId.
   - Usa helpers defensivos y fallbacks si el DOM o el núcleo no
     están listos.
   - Expone en window las funciones del módulo (renderProyectos,
     openProyectoModal, guardarProyecto, eliminarProyecto) y un
     alias `saveProyecto` para compatibilidad con el HTML o código
     previo de sgi.js.
   - Si window.renderProyectos ya existe al cargar este archivo,
     NO lo sobrescribe (permite cargar en cualquier orden).
   ============================================================ */

(function () {
    'use strict';

    // ==================== HELPERS DEFENSIVOS ====================

    function _toast(msg, tipo) {
        if (typeof window.showToast === 'function') return window.showToast(msg, tipo);
        console.log('[proyectos/toast]', tipo || 'info', msg);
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
            if (!Array.isArray(window.appState.proyectos)) window.appState.proyectos = [];
            return window.appState;
        }
        console.warn('[proyectos] appState no disponible; usando objeto temporal.');
        if (!window.appState) window.appState = {};
        if (!Array.isArray(window.appState.proyectos)) window.appState.proyectos = [];
        return window.appState;
    }

    // ==================== RENDER PROYECTOS ====================
    function renderProyectos() {
        var cont = document.getElementById('proyectosContainer');
        if (!cont) return;

        var state = _getState();
        var lista = state.proyectos || [];

        if (!lista.length) {
            cont.innerHTML = '<div class="proveedor-empty">Sin proyectos</div>';
            return;
        }

        cont.innerHTML = lista.map(function (p) {
            if (!p || typeof p !== 'object') return '';
            var estado = p.estado || 'pendiente';
            return ''
                + '<div class="card">'
                +   '<div class="flex justify-between items-start mb-2">'
                +     '<h3 class="font-semibold text-slate-800">' + _escape(p.nombre || 'Proyecto') + '</h3>'
                +     '<div class="flex gap-1">'
                +       '<button onclick="openProyectoModal(\'' + _escape(p.id) + '\')" class="text-slate-400 hover:text-primary p-1" title="Editar">✏️</button>'
                +       '<button onclick="eliminarProyecto(\'' + _escape(p.id) + '\')" class="text-slate-400 hover:text-danger p-1" title="Eliminar">🗑️</button>'
                +     '</div>'
                +   '</div>'
                +   '<p class="text-xs text-slate-600 mb-2">' + _escape(p.descripcion || '') + '</p>'
                +   '<span class="estado-badge cam">' + _escape(estado) + '</span>'
                + '</div>';
        }).join('');
    }

    // ==================== MODAL CREAR / EDITAR PROYECTO ====================
    function openProyectoModal(id) {
        var state = _getState();
        var p = id
            ? (state.proyectos || []).find(function (x) { return String(x.id) === String(id); })
            : null;

        _showModal(''
            + '<form onsubmit="guardarProyecto(event, \'' + (id || '') + '\')" class="p-5">'
            +   '<h3 class="text-lg font-bold mb-4">' + (id ? '✏️ Editar' : '➕ Nuevo') + ' Proyecto</h3>'
            +   '<div class="space-y-3">'
            +     '<input type="text" name="nombre" required placeholder="Nombre" value="' + _escape(p && p.nombre || '') + '" class="w-full border rounded p-2 text-sm">'
            +     '<textarea name="descripcion" placeholder="Descripción" class="w-full border rounded p-2 text-sm">' + _escape(p && p.descripcion || '') + '</textarea>'
            +     '<input type="text" name="estado" placeholder="Estado" value="' + _escape(p && p.estado || 'pendiente') + '" class="w-full border rounded p-2 text-sm">'
            +   '</div>'
            +   '<div class="mt-5 flex justify-end gap-2">'
            +     '<button type="button" onclick="closeModal()" class="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded">Cancelar</button>'
            +     '<button type="submit" class="px-4 py-2 text-sm bg-proyecto text-white rounded">Guardar</button>'
            +   '</div>'
            + '</form>'
        );
    }

    // ==================== GUARDAR PROYECTO ====================
    /**
     * Renombrada de `saveProyecto` (en sgi.js) a `guardarProyecto`.
     * Se expone también `window.saveProyecto` (solo si no existe) para
     * compatibilidad con HTML/JS previos que usen `onsubmit="saveProyecto(...)"`.
     *
     * Al editar se preservan campos extra que pudiera tener el proyecto
     * (p.ej. subelementos/avances si en el futuro se agregan).
     */
    function guardarProyecto(e, id) {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();

        var state = _getState();
        var form = e && e.target ? e.target : null;
        if (!form) return;

        var data = Object.fromEntries(new FormData(form).entries());

        var payload = {
            nombre: (data.nombre || '').trim(),
            descripcion: (data.descripcion || '').trim(),
            estado: (data.estado || '').trim() || 'pendiente'
        };

        if (!payload.nombre) {
            _toast('⚠️ El nombre es obligatorio', 'warning');
            return;
        }

        if (id) {
            var p = (state.proyectos || []).find(function (x) { return String(x.id) === String(id); });
            if (p) {
                // Preserva campos extra que pudieran existir (avances, subelementos, etc.)
                p.nombre = payload.nombre;
                p.descripcion = payload.descripcion;
                p.estado = payload.estado;
                p.updatedAt = Date.now();
            }
        } else {
            state.proyectos.push({
                id: _generarId('proy'),
                nombre: payload.nombre,
                descripcion: payload.descripcion,
                estado: payload.estado,
                createdAt: Date.now()
            });
        }

        _persistir();
        renderProyectos();
        _closeModal();
        _toast('✅ Proyecto guardado', 'success');
    }

    // ==================== ELIMINAR PROYECTO ====================
    function eliminarProyecto(id) {
        if (!id) return;
        if (!confirm('¿Eliminar proyecto?')) return;

        var state = _getState();
        state.proyectos = (state.proyectos || []).filter(function (x) {
            return String(x.id) !== String(id);
        });

        _persistir();
        renderProyectos();
    }

    // ==================== EXPOSICIÓN GLOBAL ====================
    // Solo exponemos si NO existen ya en window (permite cargar en cualquier orden).
    var exports = {
        renderProyectos: renderProyectos,
        openProyectoModal: openProyectoModal,
        guardarProyecto: guardarProyecto,
        eliminarProyecto: eliminarProyecto
    };
    Object.keys(exports).forEach(function (k) {
        if (typeof window[k] !== 'function') {
            window[k] = exports[k];
        } else {
            console.log('[proyectos] window.' + k + ' ya existía; se respeta.');
        }
    });

    // Alias de compatibilidad: si el HTML viejo usa saveProyecto(...)
    if (typeof window.saveProyecto !== 'function') {
        window.saveProyecto = guardarProyecto;
    }

    // ==================== INICIALIZACIÓN DEFENSIVA ====================
    function _bootstrap() {
        try {
            var tabProv = document.getElementById('tab-proyectos');
            var isVisible = tabProv && !tabProv.classList.contains('hidden');
            if (isVisible) renderProyectos();
        } catch (e) {
            console.warn('[proyectos] bootstrap warn:', e);
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', _bootstrap);
    } else {
        _bootstrap();
    }

    console.log('[proyectos.js] Módulo Proyectos cargado correctamente.');
})();