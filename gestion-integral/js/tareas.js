/* ============================================================
   MÓDULO TAREAS DIARIAS - SISTEMA DE GESTIÓN INTEGRAL (SGI)
   Archivo: gestion-integral/js/tareas.js
   v1.0 - Extraído de sgi.js v5.2 + mejoras de progreso

   Responsabilidades:
   - Render de tareas en progreso (#activeTasksContainer)
   - Badge de tareas activas (#activeTasksBadge)
   - Resumen semanal (#weeklySummaryStats + #weeklyTasksList)
   - Crear tarea libre / actividad especial (#openFreeTaskModal, #openActividadEspecialModal)
   - Vinculación desde otros módulos (#sendToDailyTasks)
   - Completar tarea (#completarTarea, alias #completarTareaDirecta)
   - NUEVAS mejoras:
     * Barra de progreso 0-100% con etiqueta y barra visual
     * Auto-completar al llegar a 100%
     * Botón directo para completar sin mover la barra
     * Botón para eliminar tarea con confirmación

   REGLAS DE COEXISTENCIA CON sgi.js:
   - NO redeclara appState, showToast, showModal, closeModal,
     saveToLocalStorage, escapeHtml, generarId, DEFINITIONS.
   - Usa helpers defensivos y fallback si el DOM o el núcleo no
     están listos.
   - Expone en window las funciones del módulo sin pisar las que
     ya existan (permite cargar en cualquier orden y evita
     colisiones con ventas.js / kits.js si ya definieron
     sendToDailyTasks).
   ============================================================ */

(function () {
    'use strict';

    // ==================== HELPERS DEFENSIVOS ====================
    function _toast(msg, tipo) {
        if (typeof window.showToast === 'function') return window.showToast(msg, tipo);
        console.log('[tareas/toast]', tipo || 'info', msg);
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
            if (!Array.isArray(window.appState.tareas)) window.appState.tareas = [];
            if (!Array.isArray(window.appState.tareasCompletadasLog)) window.appState.tareasCompletadasLog = [];
            return window.appState;
        }
        console.warn('[tareas] appState no disponible; usando objeto temporal.');
        if (!window.appState) window.appState = {};
        if (!Array.isArray(window.appState.tareas)) window.appState.tareas = [];
        if (!Array.isArray(window.appState.tareasCompletadasLog)) window.appState.tareasCompletadasLog = [];
        return window.appState;
    }

    // ==================== MIGRACIÓN ====================
    /**
     * Garantiza que cada tarea tenga `progreso` (0..100) y `completada` booleanos.
     * No persiste aquí; se persiste en el primer cambio real.
     */
    function _normalizarTareas() {
        var st = _getState();
        (st.tareas || []).forEach(function (t) {
            if (!t || typeof t !== 'object') return;
            var p = Number(t.progreso);
            if (!isFinite(p)) p = 0;
            t.progreso = Math.max(0, Math.min(100, Math.round(p)));
            t.completada = !!t.completada;
        });
    }

    // ==================== RENDER TAREAS ====================
    function renderTareas() {
        var cont = document.getElementById('activeTasksContainer');
        var badge = document.getElementById('activeTasksBadge');
        var weekly = document.getElementById('weeklyTasksList');
        var stats = document.getElementById('weeklySummaryStats');

        var st = _getState();
        _normalizarTareas();

        var tareas = (st.tareas || []).filter(function (t) { return !t.completada; });

        if (badge) {
            badge.textContent = tareas.length;
            badge.classList.toggle('hidden', tareas.length === 0);
        }

        if (cont) {
            if (!tareas.length) {
                cont.innerHTML = '<div class="proveedor-empty">Sin tareas activas</div>';
            } else {
                cont.innerHTML = tareas.map(_tareaCardHtml).join('');
            }
        }

        if (weekly) {
            var completadas = (st.tareasCompletadasLog || []).slice(-20).reverse();
            weekly.innerHTML = completadas.length
                ? completadas.map(function (t) {
                    return '<li class="flex justify-between gap-2">'
                        + '<span>' + _escape(t.titulo || '') + '</span>'
                        + '<span class="text-xs text-slate-400">'
                        + (t.completedAt ? new Date(t.completedAt).toLocaleDateString() : '')
                        + '</span>'
                        + '</li>';
                }).join('')
                : '<li class="text-slate-400">Sin tareas completadas</li>';
        }

        if (stats) {
            stats.innerHTML = '<p class="text-xs text-slate-500">'
                + tareas.length + ' activas · '
                + (st.tareasCompletadasLog || []).length + ' completadas'
                + '</p>';
        }
    }

    function _tareaCardHtml(t) {
        if (!t || typeof t !== 'object') return '';
        var p = Number(t.progreso || 0);
        if (!isFinite(p)) p = 0;
        p = Math.max(0, Math.min(100, Math.round(p)));

        return ''
            + '<div class="card flex flex-col gap-2" data-tarea-id="' + _escape(t.id) + '">'
            // Cabecera: título + descripción + acciones
            +   '<div class="flex justify-between items-start gap-2">'
            +     '<div class="flex-1 min-w-0">'
            +       '<p class="font-medium text-slate-800">' + _escape(t.titulo || 'Tarea') + '</p>'
            +       (t.descripcion ? '<p class="text-xs text-slate-500">' + _escape(t.descripcion) + '</p>' : '')
            +     '</div>'
            +     '<div class="flex gap-1 flex-shrink-0">'
            +       '<button onclick="completarTarea(\'' + _escape(t.id) + '\')" class="text-success hover:text-green-600 p-1" title="Completar tarea">✔️</button>'
            +       '<button onclick="eliminarTarea(\'' + _escape(t.id) + '\')" class="text-slate-400 hover:text-danger p-1" title="Eliminar tarea">🗑️</button>'
            +     '</div>'
            +   '</div>'
            // Barra visual de progreso
            +   '<div class="w-full bg-slate-200 rounded-full h-2 overflow-hidden">'
            +     '<div class="bg-primary h-2 transition-all" style="width:' + p + '%"></div>'
            +   '</div>'
            // Slider + etiqueta %
            +   '<div class="flex items-center gap-2">'
            +     '<input type="range" min="0" max="100" step="1" value="' + p + '" '
            +       'oninput="actualizarProgresoTarea(\'' + _escape(t.id) + '\', this.value)" '
            +       'class="flex-1 accent-primary" '
            +       'aria-label="Progreso de la tarea" />'
            +     '<span class="text-xs font-semibold text-slate-600 w-10 text-right" data-progreso-label="' + _escape(t.id) + '">' + p + '%</span>'
            +   '</div>'
            + '</div>';
    }

    // ==================== ACTUALIZAR PROGRESO ====================
    function actualizarProgresoTarea(id, valor) {
        var st = _getState();
        var t = (st.tareas || []).find(function (x) { return String(x.id) === String(id); });
        if (!t) return;

        var p = parseInt(valor, 10);
        if (!isFinite(p)) p = 0;
        p = Math.max(0, Math.min(100, p));
        t.progreso = p;
        t.updatedAt = Date.now();

        // Actualizar SOLO la etiqueta y barra visual sin re-render completo
        // (para no perder el foco del slider mientras se arrastra).
        var label = document.querySelector('[data-progreso-label="' + id + '"]');
        if (label) label.textContent = p + '%';

        var card = document.querySelector('.card[data-tarea-id="' + id + '"]');
        if (card) {
            var barra = card.querySelector('.bg-primary');
            if (barra) barra.style.width = p + '%';
        }

        // Auto-completar al llegar a 100%
        if (p >= 100) {
            completarTarea(id, /*silent=*/false, /*fromSlider=*/true);
            return;
        }

        // Persistir sin re-render completo (por rendimiento al arrastrar)
        _persistir();
    }

    // ==================== COMPLETAR TAREA ====================
    /**
     * Marca la tarea como completada. Dos modos:
     *  - Botón explícito → completa sin tocar progreso (progreso = 100).
     *  - Auto desde slider (fromSlider=true) → ya está en 100.
     * En ambos: mover al log, persistir, re-render.
     */
    function completarTarea(id, silent, fromSlider) {
        var st = _getState();
        var t = (st.tareas || []).find(function (x) { return String(x.id) === String(id); });
        if (!t) return;

        t.completada = true;
        t.progreso = 100;
        t.completedAt = Date.now();
        if (!Array.isArray(st.tareasCompletadasLog)) st.tareasCompletadasLog = [];
        st.tareasCompletadasLog.push(t);
        st.tareas = (st.tareas || []).filter(function (x) { return String(x.id) !== String(id); });

        _persistir();
        renderTareas();

        if (!silent) {
            if (fromSlider) _toast('✅ Tarea completada al llegar a 100%', 'success');
            else _toast('✅ Tarea completada', 'success');
        }
    }

    /**
     * Alias para el botón "completar directo".
     */
    function completarTareaDirecta(id) {
        return completarTarea(id, false, false);
    }

    // ==================== ELIMINAR TAREA ====================
    function eliminarTarea(id) {
        if (!id) return;
        if (!confirm('¿Eliminar esta tarea?')) return;

        var st = _getState();
        st.tareas = (st.tareas || []).filter(function (x) { return String(x.id) !== String(id); });

        _persistir();
        renderTareas();
        _toast('Tarea eliminada', 'info');
    }

    // ==================== MODAL TAREA LIBRE ====================
    function openFreeTaskModal() {
        _showModal(''
            + '<form onsubmit="saveFreeTask(event)" class="p-5">'
            +   '<h3 class="text-lg font-bold mb-4">➕ Tarea Libre</h3>'
            +   '<div class="space-y-3">'
            +     '<input type="text" name="titulo" required placeholder="Título" class="w-full border rounded p-2 text-sm">'
            +     '<textarea name="descripcion" placeholder="Descripción" class="w-full border rounded p-2 text-sm"></textarea>'
            +   '</div>'
            +   '<div class="mt-5 flex justify-end gap-2">'
            +     '<button type="button" onclick="closeModal()" class="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded">Cancelar</button>'
            +     '<button type="submit" class="px-4 py-2 text-sm bg-accent text-white rounded">Guardar</button>'
            +   '</div>'
            + '</form>'
        );
    }

    function saveFreeTask(e) {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        var form = e && e.target ? e.target : null;
        if (!form) return;
        var data = Object.fromEntries(new FormData(form).entries());
        if (!data.titulo || !data.titulo.trim()) {
            _toast('⚠️ El título es obligatorio', 'warning');
            return;
        }
        var st = _getState();
        st.tareas.push({
            id: _generarId('tar'),
            titulo: data.titulo.trim(),
            descripcion: (data.descripcion || '').trim(),
            progreso: 0,
            completada: false,
            createdAt: Date.now()
        });
        _persistir();
        renderTareas();
        _closeModal();
        _toast('✅ Tarea creada', 'success');
    }

    // Alias para la modal de "Actividad Especial"
    function openActividadEspecialModal() {
        openFreeTaskModal();
    }

    // ==================== VINCULACIÓN DESDE OTROS MÓDULOS ====================
    /**
     * Crea una tarea vinculada a `collection/itemId` (ej: ventas, kits).
     * Mantiene la misma firma que en sgi.js para no romper las llamadas
     * existentes desde ventas.js / kits.js.
     */
    function sendToDailyTasks(collection, itemId, titulo) {
        var st = _getState();
        st.tareas.push({
            id: _generarId('tar'),
            titulo: 'Revisar: ' + (titulo || ''),
            descripcion: 'Vinculado a ' + collection + '/' + itemId,
            linkedRef: { collection: collection, itemId: itemId },
            progreso: 0,
            completada: false,
            createdAt: Date.now()
        });
        _persistir();
        renderTareas();
        _toast('✅ Tarea creada desde ' + collection, 'success');
    }

    // ==================== EXPOSICIÓN GLOBAL ====================
    // Solo exponemos si NO existen ya en window (permite cargar en cualquier orden
    // y evita pisar la versión de ventas.js/kits.js si ya definieron sendToDailyTasks).
    var exports = {
        renderTareas: renderTareas,
        actualizarProgresoTarea: actualizarProgresoTarea,
        completarTarea: completarTarea,
        completarTareaDirecta: completarTareaDirecta,
        eliminarTarea: eliminarTarea,
        openFreeTaskModal: openFreeTaskModal,
        saveFreeTask: saveFreeTask,
        openActividadEspecialModal: openActividadEspecialModal,
        sendToDailyTasks: sendToDailyTasks
    };
    Object.keys(exports).forEach(function (k) {
        if (typeof window[k] !== 'function') {
            window[k] = exports[k];
        } else {
            console.log('[tareas] window.' + k + ' ya existía; se respeta.');
        }
    });

    // ==================== INICIALIZACIÓN DEFENSIVA ====================
    function _bootstrap() {
        try {
            _normalizarTareas();
            var tabTareas = document.getElementById('tab-tareas');
            var isVisible = tabTareas && !tabTareas.classList.contains('hidden');
            if (isVisible) renderTareas();
        } catch (e) {
            console.warn('[tareas] bootstrap warn:', e);
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', _bootstrap);
    } else {
        _bootstrap();
    }

    console.log('[tareas.js] Módulo Tareas Diarias cargado correctamente.');
})();