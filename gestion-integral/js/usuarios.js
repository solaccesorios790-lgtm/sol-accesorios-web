/* ============================================================
   MÓDULO USUARIOS - SISTEMA DE GESTIÓN INTEGRAL (SGI)
   Archivo: gestion-integral/js/usuarios.js
   v1.1 - Extraído de sgi.js v5.2
          + uso del helper centralizado window.esUsuarioAdministrador()

   Responsabilidades:
   - Render de la grilla de usuarios (#usuariosContainer)
   - Crear / editar / eliminar usuarios
   - Asignación de permisos (pestañas permitidas), ramas de ventas
     y acceso a Contabilidad
   - Control de acceso exclusivo para el rol Administrador
     (criterio principal: window.esUsuarioAdministrador(window.usuarioActivo))

   REGLAS DE COEXISTENCIA CON sgi.js:
   - NO redeclara appState, showToast, showModal, closeModal,
     saveToLocalStorage, escapeHtml, generarId, PESTANAS_SISTEMA,
     DIVISIONES_VENTAS, usuarioActivo, DEFINITIONS.
   - Usa helpers defensivos y fallback si el DOM o el núcleo no
     están listos.
   - Expone en window las funciones del módulo (renderUsuarios,
     openUsuarioModal, guardarUsuario, eliminarUsuario, puedeGestionarUsuarios)
     y un alias `saveUsuario` para compatibilidad con el HTML o código
     previo de sgi.js.
   ============================================================ */

(function () {
    'use strict';

    // ==================== HELPERS DEFENSIVOS ====================
    function _toast(msg, tipo) {
        if (typeof window.showToast === 'function') return window.showToast(msg, tipo);
        console.log('[usuarios/toast]', tipo || 'info', msg);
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
            if (!Array.isArray(window.appState.usuarios)) window.appState.usuarios = [];
            return window.appState;
        }
        console.warn('[usuarios] appState no disponible; usando objeto temporal.');
        if (!window.appState) window.appState = {};
        if (!Array.isArray(window.appState.usuarios)) window.appState.usuarios = [];
        return window.appState;
    }
    function _pestanasSistema() {
        if (Array.isArray(window.PESTANAS_SISTEMA)) return window.PESTANAS_SISTEMA;
        return []; // fallback: sin catálogo no podemos pintar checkboxes
    }
    function _divisionesVentas() {
        if (Array.isArray(window.DIVISIONES_VENTAS)) return window.DIVISIONES_VENTAS;
        return [
            'Sol Accesorios',
            'Sol System (Digital)',
            'Ingeniería Mecánica',
            'Sol Forestal',
            'Sol Creaciones'
        ];
    }

    // ==================== CONTROL DE ACCESO ====================
    /**
     * Devuelve `true` si el usuario activo puede gestionar usuarios.
     *
     * Criterio principal: helper centralizado window.esUsuarioAdministrador.
     * Fallback: si el helper aún no está cargado, se evalúa el rol localmente.
     * - El admin siempre puede.
     * - Otros roles solo si 'usuarios' está en `pestanas_permitidas`.
     */
    function puedeGestionarUsuarios() {
        var u = window.usuarioActivo;
        if (!u || typeof u !== 'object') return false;

        // Criterio principal: helper centralizado
        if (typeof window.esUsuarioAdministrador === 'function') {
            if (window.esUsuarioAdministrador(u)) return true;
        } else {
            // Fallback local (misma lógica que el helper del núcleo)
            var rolFb = String(u.rol || u.role || '').trim().toLowerCase();
            if (String(u.id || '') === 'admin_default') return true;
            if (rolFb === 'admin' || rolFb === 'administrador' || rolFb === 'administrator') return true;
        }

        var permitidas = Array.isArray(u.pestanas_permitidas) ? u.pestanas_permitidas : [];
        return permitidas.indexOf('usuarios') >= 0;
    }

    // ==================== RENDER USUARIOS ====================
    function renderUsuarios() {
        var cont = document.getElementById('usuariosContainer');
        if (!cont) return;

        if (!puedeGestionarUsuarios()) {
            cont.innerHTML = '<div class="proveedor-empty">⛔ Solo el administrador puede gestionar usuarios.</div>';
            return;
        }

        var st = _getState();
        var lista = st.usuarios || [];

        if (!lista.length) {
            cont.innerHTML = '<div class="proveedor-empty">Sin usuarios registrados</div>';
            return;
        }

        cont.innerHTML = lista.map(function (u) {
            if (!u || typeof u !== 'object') return '';
            var inicial = (u.nombre || 'U').charAt(0).toUpperCase();
            var rolTxt = (u.rol || u.role || 'operador').toUpperCase();
            var pestanasCount = (u.pestanas_permitidas || []).length;
            return ''
                + '<div class="usuario-card">'
                +   '<div class="flex items-center gap-3 mb-3">'
                +     '<div class="usuario-avatar">' + _escape(inicial) + '</div>'
                +     '<div class="flex-1 min-w-0">'
                +       '<p class="font-semibold text-slate-800 truncate">' + _escape(u.nombre || '') + '</p>'
                +       '<p class="text-xs text-slate-500">' + _escape(rolTxt) + '</p>'
                +     '</div>'
                +   '</div>'
                +   '<p class="text-xs text-slate-600 mb-2">Pestañas: ' + pestanasCount + '</p>'
                +   '<div class="flex gap-2">'
                +     '<button onclick="openUsuarioModal(\'' + _escape(u.id) + '\')" class="text-xs bg-slate-200 px-2 py-1 rounded" title="Editar">✏️</button>'
                +     '<button onclick="eliminarUsuario(\'' + _escape(u.id) + '\')" class="text-xs bg-red-100 text-red-600 px-2 py-1 rounded" title="Eliminar">🗑️</button>'
                +   '</div>'
                + '</div>';
        }).join('');
    }

    // ==================== MODAL CREAR / EDITAR USUARIO ====================
    function openUsuarioModal(id) {
        if (!puedeGestionarUsuarios()) {
            _toast('⛔ Solo el administrador puede gestionar usuarios', 'warning');
            return;
        }

        var st = _getState();
        var u = id
            ? (st.usuarios || []).find(function (x) { return String(x.id) === String(id); })
            : null;

        var pestanas = _pestanasSistema();
        var todasPestanas = pestanas.map(function (p) { return p.id; });
        var permitidas = (u && Array.isArray(u.pestanas_permitidas))
            ? u.pestanas_permitidas
            : todasPestanas;

        var checkboxes = pestanas.map(function (p) {
            return ''
                + '<label class="permiso-checkbox">'
                +   '<input type="checkbox" name="pestanas" value="' + _escape(p.id) + '"'
                +     (permitidas.indexOf(p.id) >= 0 ? ' checked' : '')
                +   '>'
                +   '<span>' + _escape(p.icon || '') + ' ' + _escape(p.label || p.id) + '</span>'
                + '</label>';
        }).join('');

        _showModal(''
            + '<form onsubmit="guardarUsuario(event, \'' + (id || '') + '\')" class="p-5 max-h-[90vh] overflow-y-auto">'
            +   '<h3 class="text-lg font-bold mb-4">' + (id ? '✏️ Editar' : '➕ Nuevo') + ' Usuario</h3>'
            +   '<div class="space-y-3">'
            +     '<input type="text" name="nombre" required placeholder="Nombre" value="' + _escape(u && u.nombre || '') + '" class="w-full border rounded p-2 text-sm">'
            +     '<input type="text" name="rol" placeholder="Rol (admin / operador)" value="' + _escape(u && (u.rol || u.role) || 'operador') + '" class="w-full border rounded p-2 text-sm">'
            +   '</div>'
            +   '<div class="mt-4">'
            +     '<p class="text-sm font-semibold text-slate-700 mb-2">Pestañas permitidas</p>'
            +     '<div class="grid grid-cols-2 gap-1">' + checkboxes + '</div>'
            +   '</div>'
            +   '<div class="mt-4">'
            +     '<label class="rama-checkbox">'
            +       '<input type="checkbox" name="puede_ver_contabilidad"' + (u && u.puede_ver_contabilidad ? ' checked' : '') + '>'
            +       '<span>Puede ver Contabilidad</span>'
            +     '</label>'
            +   '</div>'
            +   '<div class="mt-5 flex justify-end gap-2">'
            +     '<button type="button" onclick="closeModal()" class="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded">Cancelar</button>'
            +     '<button type="submit" class="px-4 py-2 text-sm bg-usuarios text-white rounded">Guardar</button>'
            +   '</div>'
            + '</form>'
        );
    }

    // ==================== GUARDAR USUARIO ====================
    /**
     * Renombrada de `saveUsuario` (en sgi.js) a `guardarUsuario`.
     * Al editar, conserva `ramas_ventas` existentes (o copia las
     * divisiones por defecto si no las tenía) y `activo`.
     */
    function guardarUsuario(e, id) {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        if (!puedeGestionarUsuarios()) {
            _toast('⛔ Solo el administrador puede guardar usuarios', 'warning');
            return;
        }

        var st = _getState();
        var form = e && e.target ? e.target : null;
        if (!form) return;

        var data = Object.fromEntries(new FormData(form).entries());
        var pestanas = Array.prototype.slice
            .call(form.querySelectorAll('input[name="pestanas"]:checked'))
            .map(function (i) { return i.value; });
        var puedeCont = form.querySelector('input[name="puede_ver_contabilidad"]')?.checked || false;

        if (!data.nombre || !data.nombre.trim()) {
            _toast('⚠️ El nombre es obligatorio', 'warning');
            return;
        }

        var payload = {
            nombre: data.nombre.trim(),
            rol: (data.rol || 'operador').trim(),
            pestanas_permitidas: pestanas,
            puede_ver_contabilidad: puedeCont,
            activo: true
        };

        if (id) {
            var u = (st.usuarios || []).find(function (x) { return String(x.id) === String(id); });
            if (u) {
                // Preserva ramas_ventas si existían; si no, asigna las por defecto.
                u.ramas_ventas = Array.isArray(u.ramas_ventas) && u.ramas_ventas.length
                    ? u.ramas_ventas
                    : _divisionesVentas().slice();
                u.nombre = payload.nombre;
                u.rol = payload.rol;
                u.pestanas_permitidas = payload.pestanas_permitidas;
                u.puede_ver_contabilidad = payload.puede_ver_contabilidad;
                u.updatedAt = Date.now();
            }
        } else {
            st.usuarios.push({
                id: _generarId('usr'),
                nombre: payload.nombre,
                rol: payload.rol,
                pestanas_permitidas: payload.pestanas_permitidas,
                puede_ver_contabilidad: payload.puede_ver_contabilidad,
                ramas_ventas: _divisionesVentas().slice(),
                activo: true,
                createdAt: Date.now()
            });
        }

        _persistir();
        renderUsuarios();
        _closeModal();
        _toast('✅ Usuario guardado', 'success');
    }

    // ==================== ELIMINAR USUARIO ====================
    function eliminarUsuario(id) {
        if (!id) return;
        if (!puedeGestionarUsuarios()) {
            _toast('⛔ Solo el administrador puede eliminar usuarios', 'warning');
            return;
        }

        // No permitir borrar el propio usuario activo para no dejar la sesión huérfana
        var activo = window.usuarioActivo;
        if (activo && String(activo.id) === String(id)) {
            _toast('⚠️ No puedes eliminar tu propio usuario activo', 'warning');
            return;
        }

        if (!confirm('¿Eliminar usuario?')) return;
        var st = _getState();
        st.usuarios = (st.usuarios || []).filter(function (x) {
            return String(x.id) !== String(id);
        });
        _persistir();
        renderUsuarios();
        _toast('Usuario eliminado', 'success');
    }

    // ==================== EXPOSICIÓN GLOBAL ====================
    // Solo exponemos si NO existen ya en window (permite cargar en cualquier orden).
    var exports = {
        renderUsuarios: renderUsuarios,
        openUsuarioModal: openUsuarioModal,
        guardarUsuario: guardarUsuario,
        eliminarUsuario: eliminarUsuario,
        puedeGestionarUsuarios: puedeGestionarUsuarios
    };
    Object.keys(exports).forEach(function (k) {
        if (typeof window[k] !== 'function') {
            window[k] = exports[k];
        } else {
            console.log('[usuarios] window.' + k + ' ya existía; se respeta.');
        }
    });

    // Alias de compatibilidad: si el HTML viejo usa saveUsuario(...)
    if (typeof window.saveUsuario !== 'function') {
        window.saveUsuario = guardarUsuario;
    }

    // ==================== INICIALIZACIÓN DEFENSIVA ====================
    function _bootstrap() {
        try {
            var tabUsr = document.getElementById('tab-usuarios');
            var isVisible = tabUsr && !tabUsr.classList.contains('hidden');
            if (isVisible) renderUsuarios();
        } catch (e) {
            console.warn('[usuarios] bootstrap warn:', e);
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', _bootstrap);
    } else {
        _bootstrap();
    }

    console.log('[usuarios.js] Módulo Usuarios cargado correctamente.');
})();