/* ============================================================
   MÓDULO CLIENTES + CLIENTES B2B - SISTEMA DE GESTIÓN INTEGRAL (SGI)
   Archivo: gestion-integral/js/clientes-clientesb2b.js
   v1.0 - Extraído de sgi.js v5.2

   Responsabilidades:
   - Clientes: render activos/archivados, toggle de archivados,
     modal de alta/edición, guardar, archivar/restaurar, eliminar.
   - Clientes B2B: render activos/archivados, toggle de archivados,
     modal de alta/edición, guardar, archivar/restaurar, eliminar.

   REGLAS DE COEXISTENCIA CON sgi.js:
   - NO redeclara appState, showToast, showModal, closeModal,
     saveToLocalStorage, escapeHtml, generarId.
   - NO toca openSeleccionarClienteModal/preseleccionarCliente
     (esos ya fueron extraídos a ventas.js).
   - Usa getters/setters defensivos para `mostrarArchivados` y
     `mostrarB2BArchivados` que viven en sgi.js como `let`.
   - Expone en window todas las funciones para que sgi.js/switchTab/
     renderAll las invoquen sin romperse.
   ============================================================ */

(function () {
    'use strict';

    // ==================== FALLBACKS LOCALES ====================
    // Solo se usan si sgi.js aún no cargó o no definió el global.
    var _mostrarArchivadosFallback = false;
    var _mostrarB2BArchivadosFallback = false;

    // ==================== HELPERS DEFENSIVOS ====================

    function _toast(msg, tipo) {
        if (typeof window.showToast === 'function') return window.showToast(msg, tipo);
        console.log('[clientes/toast]', tipo || 'info', msg);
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
            if (!Array.isArray(window.appState.clientes)) window.appState.clientes = [];
            if (!Array.isArray(window.appState.clientesB2B)) window.appState.clientesB2B = [];
            return window.appState;
        }
        console.warn('[clientes] appState no disponible; usando objeto temporal.');
        if (!window.appState) window.appState = {};
        if (!Array.isArray(window.appState.clientes)) window.appState.clientes = [];
        if (!Array.isArray(window.appState.clientesB2B)) window.appState.clientesB2B = [];
        return window.appState;
    }

    // ==================== FLAGS DE ARCHIVADOS (getter/setter) ====================
    function getMostrarArchivados() {
        if (typeof window.mostrarArchivados === 'boolean') return window.mostrarArchivados;
        return _mostrarArchivadosFallback;
    }
    function setMostrarArchivados(v) {
        _mostrarArchivadosFallback = !!v;
        try { window.mostrarArchivados = !!v; } catch (e) {}
    }

    function getMostrarB2BArchivados() {
        if (typeof window.mostrarB2BArchivados === 'boolean') return window.mostrarB2BArchivados;
        return _mostrarB2BArchivadosFallback;
    }
    function setMostrarB2BArchivados(v) {
        _mostrarB2BArchivadosFallback = !!v;
        try { window.mostrarB2BArchivados = !!v; } catch (e) {}
    }

    // ==================== CLIENTES - RENDER ====================
    function renderClientes() {
        var activos = document.getElementById('clientesContainer');
        var archivados = document.getElementById('clientesArchivadosContainer');
        var countEl = document.getElementById('archivadosCount');
        if (!activos) return;

        var state = _getState();
        var lista = state.clientes || [];
        var act = lista.filter(function (c) { return !c.archivado; });
        var arc = lista.filter(function (c) { return c.archivado; });

        if (countEl) countEl.textContent = arc.length;
        activos.innerHTML = act.length
            ? act.map(clienteCardHtml).join('')
            : '<div class="proveedor-empty">Sin clientes activos</div>';

        if (archivados) {
            archivados.innerHTML = arc.length
                ? arc.map(clienteCardHtml).join('')
                : '<div class="proveedor-empty">Sin clientes archivados</div>';
        }
    }

    function clienteCardHtml(c) {
        if (!c || typeof c !== 'object') return '';
        var tel = c.telefono1 || c.telefono || '';
        return ''
            + '<div class="usuario-card">'
            +   '<div class="flex items-center gap-3 mb-3">'
            +     '<div class="usuario-avatar">' + _escape((c.nombre || 'C').charAt(0).toUpperCase()) + '</div>'
            +     '<div class="flex-1 min-w-0">'
            +       '<p class="font-semibold text-slate-800 truncate">' + _escape(c.nombre) + '</p>'
            +       '<p class="text-xs text-slate-500">' + _escape(tel) + '</p>'
            +     '</div>'
            +   '</div>'
            +   (c.direccion ? '<p class="text-xs text-slate-600 mb-2">📍 ' + _escape(c.direccion) + '</p>' : '')
            +   (c.email ? '<p class="text-xs text-slate-600 mb-2">✉️ ' + _escape(c.email) + '</p>' : '')
            +   '<div class="flex gap-2 mt-3">'
            +     (c.telefono1 && typeof window.enviarWhatsApp === 'function'
                    ? '<button onclick="enviarWhatsApp(\'' + _escape(c.telefono1) + '\',\'Hola ' + _escape(c.nombre) + '\')" class="text-xs bg-whatsapp text-white px-2 py-1 rounded">💬 WhatsApp</button>'
                    : '')
            +     '<button onclick="openClienteModal(\'' + _escape(c.id) + '\')" class="text-xs bg-slate-200 text-slate-700 px-2 py-1 rounded">✏️ Editar</button>'
            +     '<button onclick="archivarCliente(\'' + _escape(c.id) + '\')" class="text-xs bg-slate-100 text-slate-600 px-2 py-1 rounded">' + (c.archivado ? '↩️' : '📦') + '</button>'
            +     '<button onclick="eliminarCliente(\'' + _escape(c.id) + '\')" class="text-xs bg-red-100 text-red-600 px-2 py-1 rounded">🗑️</button>'
            +   '</div>'
            + '</div>';
    }

    // ==================== CLIENTES - TOGGLE ARCHIVADOS ====================
    function toggleArchivados() {
        setMostrarArchivados(!getMostrarArchivados());
        var container = document.getElementById('clientesArchivadosContainer');
        var text = document.getElementById('toggleArchivadosText');
        if (container && text) {
            container.classList.toggle('hidden', !getMostrarArchivados());
            text.textContent = getMostrarArchivados() ? 'Ocultar' : 'Mostrar';
        }
    }

    // ==================== CLIENTES - MODAL ====================
    function openClienteModal(id) {
        var state = _getState();
        var c = id ? (state.clientes || []).find(function (x) { return x.id === id; }) : null;

        _showModal(''
            + '<form onsubmit="saveCliente(event, \'' + (id || '') + '\')" class="p-5 max-h-[90vh] overflow-y-auto">'
            +   '<h3 class="text-lg font-bold mb-4">' + (id ? '✏️ Editar' : '➕ Nuevo') + ' Cliente</h3>'
            +   '<div class="space-y-3">'
            +     '<input type="text" name="nombre" required placeholder="Nombre" value="' + _escape(c && c.nombre || '') + '" class="w-full border rounded p-2 text-sm">'
            +     '<input type="text" name="telefono1" placeholder="Teléfono 1" value="' + _escape(c && c.telefono1 || '') + '" class="w-full border rounded p-2 text-sm">'
            +     '<input type="text" name="telefono2" placeholder="Teléfono 2" value="' + _escape(c && c.telefono2 || '') + '" class="w-full border rounded p-2 text-sm">'
            +     '<input type="email" name="email" placeholder="Email" value="' + _escape(c && c.email || '') + '" class="w-full border rounded p-2 text-sm">'
            +     '<input type="text" name="direccion" placeholder="Dirección" value="' + _escape(c && c.direccion || '') + '" class="w-full border rounded p-2 text-sm">'
            +   '</div>'
            +   '<div class="mt-5 flex justify-end gap-2">'
            +     '<button type="button" onclick="closeModal()" class="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded">Cancelar</button>'
            +     '<button type="submit" class="px-4 py-2 text-sm bg-primary text-white rounded">Guardar</button>'
            +   '</div>'
            + '</form>'
        );
    }

    // ==================== CLIENTES - GUARDAR / ARCHIVAR / ELIMINAR ====================
    function saveCliente(e, id) {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        var state = _getState();
        var form = e && e.target ? e.target : null;
        if (!form) return;

        var data = Object.fromEntries(new FormData(form).entries());

        if (id) {
            var c = (state.clientes || []).find(function (x) { return x.id === id; });
            if (c) Object.assign(c, data);
        } else {
            state.clientes.push({
                id: _generarId('cli'),
                nombre: data.nombre,
                telefono1: data.telefono1,
                telefono2: data.telefono2,
                email: data.email,
                direccion: data.direccion,
                archivado: false,
                createdAt: Date.now()
            });
        }

        _persistir();
        renderClientes();
        _closeModal();
        _toast('✅ Cliente guardado', 'success');
    }

    function archivarCliente(id) {
        var state = _getState();
        var c = (state.clientes || []).find(function (x) { return x.id === id; });
        if (!c) return;
        c.archivado = !c.archivado;
        _persistir();
        renderClientes();
    }

    function eliminarCliente(id) {
        if (!confirm('¿Eliminar cliente?')) return;
        var state = _getState();
        state.clientes = (state.clientes || []).filter(function (x) { return x.id !== id; });
        _persistir();
        renderClientes();
        _toast('Cliente eliminado', 'success');
    }

    // ==================== CLIENTES B2B - RENDER ====================
    function renderClientesB2B() {
        var activos = document.getElementById('clientesB2BContainer');
        var archivados = document.getElementById('clientesB2BArchivadosContainer');
        var countEl = document.getElementById('b2bArchivadosCount');
        if (!activos) return;

        var state = _getState();
        var lista = state.clientesB2B || [];
        var act = lista.filter(function (c) { return !c.archivado; });
        var arc = lista.filter(function (c) { return c.archivado; });

        if (countEl) countEl.textContent = arc.length;
        activos.innerHTML = act.length
            ? act.map(clienteB2BCardHtml).join('')
            : '<div class="proveedor-empty">Sin clientes B2B activos</div>';

        if (archivados) {
            archivados.innerHTML = arc.length
                ? arc.map(clienteB2BCardHtml).join('')
                : '<div class="proveedor-empty">Sin clientes B2B archivados</div>';
        }
    }

    function clienteB2BCardHtml(c) {
        if (!c || typeof c !== 'object') return '';
        return ''
            + '<div class="usuario-card">'
            +   '<div class="flex items-center gap-3 mb-3">'
            +     '<div class="usuario-avatar" style="background:linear-gradient(135deg,#8b5cf6,#0ea5e9)">' + _escape((c.empresa || 'B').charAt(0).toUpperCase()) + '</div>'
            +     '<div class="flex-1 min-w-0">'
            +       '<p class="font-semibold text-slate-800 truncate">' + _escape(c.empresa || c.nombre || '') + '</p>'
            +       '<p class="text-xs text-slate-500">' + _escape(c.contacto || '') + '</p>'
            +     '</div>'
            +   '</div>'
            +   (c.telefono1 ? '<p class="text-xs text-slate-600 mb-2">📞 ' + _escape(c.telefono1) + '</p>' : '')
            +   (c.email ? '<p class="text-xs text-slate-600 mb-2">✉️ ' + _escape(c.email) + '</p>' : '')
            +   '<div class="flex gap-2 mt-3">'
            +     '<button onclick="openClienteB2BModal(\'' + _escape(c.id) + '\')" class="text-xs bg-slate-200 text-slate-700 px-2 py-1 rounded">✏️ Editar</button>'
            +     '<button onclick="archivarClienteB2B(\'' + _escape(c.id) + '\')" class="text-xs bg-slate-100 text-slate-600 px-2 py-1 rounded">' + (c.archivado ? '↩️' : '📦') + '</button>'
            +     '<button onclick="eliminarClienteB2B(\'' + _escape(c.id) + '\')" class="text-xs bg-red-100 text-red-600 px-2 py-1 rounded">🗑️</button>'
            +   '</div>'
            + '</div>';
    }

    // ==================== CLIENTES B2B - TOGGLE ARCHIVADOS ====================
    function toggleB2BArchivados() {
        setMostrarB2BArchivados(!getMostrarB2BArchivados());
        var container = document.getElementById('clientesB2BArchivadosContainer');
        var text = document.getElementById('toggleB2BArchivadosText');
        if (container && text) {
            container.classList.toggle('hidden', !getMostrarB2BArchivados());
            text.textContent = getMostrarB2BArchivados() ? 'Ocultar' : 'Mostrar';
        }
    }

    // ==================== CLIENTES B2B - MODAL ====================
    function openClienteB2BModal(id) {
        var state = _getState();
        var c = id ? (state.clientesB2B || []).find(function (x) { return x.id === id; }) : null;

        _showModal(''
            + '<form onsubmit="saveClienteB2B(event, \'' + (id || '') + '\')" class="p-5 max-h-[90vh] overflow-y-auto">'
            +   '<h3 class="text-lg font-bold mb-4">' + (id ? '✏️ Editar' : '➕ Nuevo') + ' Cliente B2B</h3>'
            +   '<div class="space-y-3">'
            +     '<input type="text" name="empresa" required placeholder="Empresa" value="' + _escape(c && c.empresa || '') + '" class="w-full border rounded p-2 text-sm">'
            +     '<input type="text" name="contacto" placeholder="Contacto" value="' + _escape(c && c.contacto || '') + '" class="w-full border rounded p-2 text-sm">'
            +     '<input type="text" name="telefono1" placeholder="Teléfono" value="' + _escape(c && c.telefono1 || '') + '" class="w-full border rounded p-2 text-sm">'
            +     '<input type="email" name="email" placeholder="Email" value="' + _escape(c && c.email || '') + '" class="w-full border rounded p-2 text-sm">'
            +     '<input type="text" name="direccion" placeholder="Dirección" value="' + _escape(c && c.direccion || '') + '" class="w-full border rounded p-2 text-sm">'
            +   '</div>'
            +   '<div class="mt-5 flex justify-end gap-2">'
            +     '<button type="button" onclick="closeModal()" class="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded">Cancelar</button>'
            +     '<button type="submit" class="px-4 py-2 text-sm bg-b2b text-white rounded">Guardar</button>'
            +   '</div>'
            + '</form>'
        );
    }

    // ==================== CLIENTES B2B - GUARDAR / ARCHIVAR / ELIMINAR ====================
    function saveClienteB2B(e, id) {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        var state = _getState();
        var form = e && e.target ? e.target : null;
        if (!form) return;

        var data = Object.fromEntries(new FormData(form).entries());

        if (id) {
            var c = (state.clientesB2B || []).find(function (x) { return x.id === id; });
            if (c) Object.assign(c, data);
        } else {
            state.clientesB2B.push({
                id: _generarId('b2b'),
                empresa: data.empresa,
                contacto: data.contacto,
                telefono1: data.telefono1,
                email: data.email,
                direccion: data.direccion,
                archivado: false,
                createdAt: Date.now()
            });
        }

        _persistir();
        renderClientesB2B();
        _closeModal();
        _toast('✅ Cliente B2B guardado', 'success');
    }

    function archivarClienteB2B(id) {
        var state = _getState();
        var c = (state.clientesB2B || []).find(function (x) { return x.id === id; });
        if (!c) return;
        c.archivado = !c.archivado;
        _persistir();
        renderClientesB2B();
    }

    function eliminarClienteB2B(id) {
        if (!confirm('¿Eliminar cliente B2B?')) return;
        var state = _getState();
        state.clientesB2B = (state.clientesB2B || []).filter(function (x) { return x.id !== id; });
        _persistir();
        renderClientesB2B();
        _toast('Cliente B2B eliminado', 'success');
    }

    // ==================== EXPOSICIÓN GLOBAL ====================
    // Solo exponemos si NO existen ya en window (para no pisar sgi.js
    // si se carga en orden inverso).
    var exports = {
        // Clientes
        renderClientes: renderClientes,
        toggleArchivados: toggleArchivados,
        openClienteModal: openClienteModal,
        saveCliente: saveCliente,
        archivarCliente: archivarCliente,
        eliminarCliente: eliminarCliente,
        // Clientes B2B
        renderClientesB2B: renderClientesB2B,
        toggleB2BArchivados: toggleB2BArchivados,
        openClienteB2BModal: openClienteB2BModal,
        saveClienteB2B: saveClienteB2B,
        archivarClienteB2B: archivarClienteB2B,
        eliminarClienteB2B: eliminarClienteB2B
    };
    Object.keys(exports).forEach(function (k) {
        if (typeof window[k] !== 'function') {
            window[k] = exports[k];
        }
    });

    // ==================== INICIALIZACIÓN DEFENSIVA ====================
    function _bootstrap() {
        try {
            var tabClientes = document.getElementById('tab-clientes');
            if (tabClientes && !tabClientes.classList.contains('hidden')) renderClientes();
            var tabB2B = document.getElementById('tab-clientesB2B');
            if (tabB2B && !tabB2B.classList.contains('hidden')) renderClientesB2B();
        } catch (e) {
            console.warn('[clientes] bootstrap warn:', e);
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', _bootstrap);
    } else {
        _bootstrap();
    }

    console.log('[clientes-clientesb2b.js] Módulo Clientes + Clientes B2B cargado correctamente.');
})();