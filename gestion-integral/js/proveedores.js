/* ============================================================
   MÓDULO PROVEEDORES - SISTEMA DE GESTIÓN INTEGRAL (SGI)
   Archivo: gestion-integral/js/proveedores.js
   v1.2 - Extraído de sgi.js v5.2 + listado desplegable de Bodega
          + soporte de enlace de tienda en línea (campo `link`)
          + limpieza de vínculos en herramientas al eliminar

   Responsabilidades:
   - Render de tarjetas/acordeón de proveedores
   - Crear / editar / eliminar proveedor
   - Expandir/contraer tarjeta de proveedor
   - Listado desplegable (encogible/estirable) de los productos
     registrados en Bodega dentro de cada proveedor, con acciones
     para vincular/desvincular materiales y agregarlos al carrito
     (delegando en bodega.js si está disponible).
   - Campo opcional `link` (tienda en línea / catálogo / perfil)
     mostrado como enlace seguro en la tarjeta del proveedor.

   REGLAS DE COEXISTENCIA CON sgi.js:
   - NO redeclara appState, showToast, showModal, closeModal,
     saveToLocalStorage, escapeHtml, formatNumber, generarId.
   - Usa helpers defensivos y fallbacks si el DOM o el núcleo no
     están listos.
   - No toca el módulo Bodega: delega en window.agregarMaterialAlCarrito
     y window.quitarVinculoProveedorBodega si existen (creados por
     bodega.js). Si no existen, hace un fallback directo.
   - Si window.renderProveedores ya existe al cargarse este archivo,
     NO lo sobrescribe (permite cargar en cualquier orden).
   ============================================================ */

(function () {
    'use strict';

    // ==================== HELPERS DEFENSIVOS ====================

    function _toast(msg, tipo) {
        if (typeof window.showToast === 'function') return window.showToast(msg, tipo);
        console.log('[proveedores/toast]', tipo || 'info', msg);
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
            if (!Array.isArray(window.appState.proveedores)) window.appState.proveedores = [];
            if (!Array.isArray(window.appState.bodega)) window.appState.bodega = [];
            if (!Array.isArray(window.appState.herramientas)) window.appState.herramientas = [];
            return window.appState;
        }
        console.warn('[proveedores] appState no disponible; usando objeto temporal.');
        if (!window.appState) window.appState = {};
        if (!Array.isArray(window.appState.proveedores)) window.appState.proveedores = [];
        if (!Array.isArray(window.appState.bodega)) window.appState.bodega = [];
        if (!Array.isArray(window.appState.herramientas)) window.appState.herramientas = [];
        return window.appState;
    }

    // ==================== NORMALIZACIÓN DE ENLACE (LINK) ====================
    /**
     * Sanitiza/normaliza un enlace introducido por el usuario.
     *
     * Reglas:
     *   - Si viene vacío / null / undefined -> devuelve "" (string vacío).
     *   - Si ya trae esquema http:// o https:// válido -> se respeta tal cual.
     *   - Si trae otro esquema (javascript:, data:, ftp:, etc.) -> se descarta
     *     y se devuelve "" (nunca permitimos esquemas peligrosos).
     *   - Si no trae esquema (ej. "www.tienda.com" o "tienda.com") -> antepone
     *     "https://" de forma segura.
     *
     * @param {string} raw
     * @returns {string} URL normalizada o "".
     */
    function _normalizarLink(raw) {
        if (raw === null || raw === undefined) return '';
        var str = String(raw).trim();
        if (!str) return '';

        // Detectar esquema existente
        var m = str.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
        if (m) {
            var esquema = m[1].toLowerCase();
            if (esquema === 'http' || esquema === 'https') {
                // Validar que sea parseable como URL
                try {
                    var u = new URL(str);
                    if (u.protocol === 'http:' || u.protocol === 'https:') {
                        return u.href;
                    }
                } catch (e) {
                    return '';
                }
                return '';
            }
            // Cualquier otro esquema (javascript:, data:, ftp:, mailto:, etc.) se rechaza
            return '';
        }

        // Sin esquema: anteponer https://
        var conEsquema = 'https://' + str;
        try {
            var u2 = new URL(conEsquema);
            if (u2.protocol !== 'https:') return '';
            if (!u2.hostname || u2.hostname.indexOf('.') < 0) {
                // Un hostname sin punto (ej. "localhost") no se considera tienda pública;
                // igual lo permitimos si es localhost por conveniencia de pruebas.
                if (u2.hostname !== 'localhost') return '';
            }
            return u2.href;
        } catch (e) {
            return '';
        }
    }

    // ==================== NORMALIZACIÓN DE VÍNCULOS MATERIAL-PROVEEDOR ====================
    /**
     * Devuelve los IDs de proveedor asociados a un material de bodega.
     * Soporta:
     *   - material.proveedoresIds: string[]  (formato nuevo, el de bodega.js)
     *   - material.proveedoresVinculados: string[] (migración)
     *   - material.proveedorId: string       (legacy, 1 solo)
     */
    function _getProveedoresDeMaterial(material) {
        if (!material || typeof material !== 'object') return [];
        var set = {};
        var result = [];
        function add(id) {
            if (!id) return;
            var key = String(id);
            if (!set[key]) { set[key] = true; result.push(key); }
        }
        if (Array.isArray(material.proveedoresIds)) material.proveedoresIds.forEach(add);
        if (Array.isArray(material.proveedoresVinculados)) material.proveedoresVinculados.forEach(add);
        if (material.proveedorId) add(material.proveedorId);
        return result;
    }

    function _setProveedoresDeMaterial(material, ids) {
        if (!material || typeof material !== 'object') return;
        var limpio = Array.from(new Set((ids || []).map(String).filter(Boolean)));
        material.proveedoresIds = limpio;
        if (limpio.length === 1) material.proveedorId = limpio[0];
        else delete material.proveedorId;
        material.proveedoresVinculados = limpio.slice();
    }

    function _materialVinculadoAProveedor(material, proveedorId) {
        return _getProveedoresDeMaterial(material).indexOf(String(proveedorId)) >= 0;
    }

    // ==================== RENDER PROVEEDORES ====================
    function renderProveedores() {
        var cont = document.getElementById('proveedoresContainer');
        if (!cont) return;
        var state = _getState();
        var lista = state.proveedores || [];
        cont.innerHTML = lista.length
            ? lista.map(proveedorCardHtml).join('')
            : '<div class="proveedor-empty">Sin proveedores registrados</div>';
    }

    function proveedorCardHtml(p) {
        if (!p || typeof p !== 'object') return '';

        // ---- Sección legado: productos propios del proveedor ----
        var productos = (p.productos || []).map(function (pr) {
            return ''
                + '<div class="producto-item">'
                +   '<span class="producto-nombre">' + _escape(pr.nombre) + '</span>'
                +   '<span class="producto-tipo ' + (pr.comprado ? 'comprado' : 'cotizado') + '">'
                +     (pr.comprado ? 'Comprado' : 'Cotizado')
                +   '</span>'
                +   '<span class="producto-precio">Q ' + _formatNumber(pr.precio || 0) + '</span>'
                + '</div>';
        }).join('') || '<p class="text-xs text-slate-400">Sin productos</p>';

        // ---- NUEVO: listado colapsable de productos registrados en Bodega ----
        //   Cada proveedor tiene su propia sección con su propio estado de
        //   colapso (persistido en memoria por `p._bodegaExpanded`).
        var bodegaHtml = _seccionBodegaHtml(p);

        // ---- Enlace de tienda en línea (opcional) ----
        // Se muestra como botón/enlace seguro dentro del cuerpo de la tarjeta.
        // Usa event.stopPropagation() para no disparar el acordeón de la tarjeta.
        var linkHtml = '';
        if (p.link) {
            var linkSeguro = _normalizarLink(p.link);
            if (linkSeguro) {
                linkHtml = ''
                    + '<div class="proveedor-info" style="border-bottom:none;padding-top:0.25rem;">'
                    +   '<span>🌐 Tienda en línea: '
                    +     '<a href="' + _escape(linkSeguro) + '" '
                    +        'target="_blank" '
                    +        'rel="noopener noreferrer" '
                    +        'onclick="event.stopPropagation()" '
                    +        'style="color:#0ea5e9;text-decoration:underline;word-break:break-all;">'
                    +       _escape(linkSeguro)
                    +     '</a>'
                    +   '</span>'
                    + '</div>';
            }
        }

        return ''
            + '<div class="proveedor-card" data-proveedor-id="' + _escape(p.id) + '">'
            +   '<div class="proveedor-header" onclick="toggleProveedorCard(\'' + _escape(p.id) + '\')">'
            +     '<div class="proveedor-header-left">'
            +       '<div class="proveedor-avatar">' + _escape((p.nombre || 'P').charAt(0).toUpperCase()) + '</div>'
            +       '<div class="min-w-0">'
            +         '<p class="proveedor-nombre">' + _escape(p.nombre) + '</p>'
            +         '<p class="proveedor-vendedor">' + _escape(p.vendedor || '') + '</p>'
            +       '</div>'
            +     '</div>'
            +     '<div class="proveedor-acciones">'
            +       '<button onclick="event.stopPropagation();openProveedorModal(\'' + _escape(p.id) + '\')" title="Editar">✏️</button>'
            +       '<button class="danger" onclick="event.stopPropagation();eliminarProveedor(\'' + _escape(p.id) + '\')" title="Eliminar">🗑️</button>'
            +     '</div>'
            +     '<span class="proveedor-chevron">▶</span>'
            +   '</div>'
            +   '<div class="proveedor-body">'
            +     '<div class="proveedor-info">'
            +       (p.telefono ? '<span>📞 ' + _escape(p.telefono) + '</span>' : '')
            +       (p.email ? '<span>✉️ ' + _escape(p.email) + '</span>' : '')
            +     '</div>'
            +     linkHtml
            +     '<div class="proveedor-seccion">'
            +       '<h4>Productos</h4>'
            +       productos
            +     '</div>'
            +     bodegaHtml
            +   '</div>'
            + '</div>';
    }

    // ==================== SECCIÓN BODEGA (colapsable) ====================
    /**
     * Genera el bloque desplegable/encogible de "Productos registrados en Bodega".
     * Persiste el estado de colapso en el propio objeto del proveedor (no en appState,
     * es solo estado visual) para mantener la simplicidad.
     */
    function _seccionBodegaHtml(p) {
        var state = _getState();
        var bodega = state.bodega || [];
        var expandido = !!p._bodegaExpanded;

        // Contador de materiales vinculados a este proveedor
        var vinculadosCount = 0;
        bodega.forEach(function (m) {
            if (_materialVinculadoAProveedor(m, p.id)) vinculadosCount++;
        });

        // Encabezado clickeable con indicador ▲/▼
        var chevron = expandido ? '▲' : '▼';
        var header = ''
            + '<button type="button" '
            +   'onclick="event.stopPropagation();toggleBodegaSeccionProveedor(\'' + _escape(p.id) + '\')" '
            +   'class="w-full flex items-center justify-between px-3 py-2 mt-3 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold transition">'
            +   '<span>📦 Productos registrados en Bodega (' + bodega.length + ')</span>'
            +   '<span class="flex items-center gap-2">'
            +     '<span class="text-xs text-slate-500">' + vinculadosCount + ' vinculado(s)</span>'
            +     '<span>' + chevron + '</span>'
            +   '</span>'
            + '</button>';

        if (!expandido) {
            return header;
        }

        // Contenido desplegado
        var contenido;
        if (!bodega.length) {
            contenido = '<div class="text-xs text-slate-400 py-2">No hay materiales registrados en Bodega.</div>';
        } else {
            contenido = bodega.map(function (m) {
                var vinculado = _materialVinculadoAProveedor(m, p.id);
                var nombre = _escape(m.nombre || 'Material');
                var tipo = m.tipo ? _escape(m.tipo) : '';
                var medida = m.medida ? _escape(m.medida) : '';
                var referencia = m.referencia ? _escape(m.referencia) : '';
                var meta = [tipo, medida, referencia].filter(Boolean).join(' · ');
                var cantidad = Number(m.cantidad || 0);
                var costo = _formatNumber(m.costo || 0);

                var botonVincular = vinculado
                    ? '<button type="button" onclick="event.stopPropagation();desvincularMaterialDeProveedor(\'' + _escape(p.id) + '\',\'' + _escape(m.id) + '\')" class="text-xs bg-red-100 text-red-700 px-2 py-1 rounded" title="Quitar vínculo">🔓 Desvincular</button>'
                    : '<button type="button" onclick="event.stopPropagation();vincularMaterialAProveedor(\'' + _escape(p.id) + '\',\'' + _escape(m.id) + '\')" class="text-xs bg-amber-100 text-amber-800 px-2 py-1 rounded" title="Vincular a este proveedor">🔗 Vincular</button>';

                var botonCarrito = '<button type="button" onclick="event.stopPropagation();agregarMaterialAlCarritoDesdeProveedor(\'' + _escape(p.id) + '\',\'' + _escape(m.id) + '\')" class="text-xs bg-emerald-100 text-emerald-800 px-2 py-1 rounded" title="Agregar al carrito">🛒 Al carrito</button>';

                return ''
                    + '<div class="producto-item" style="align-items:flex-start;">'
                    +   '<div class="flex-1 min-w-0">'
                    +     '<div class="producto-nombre">' + (vinculado ? '✅ ' : '') + nombre + '</div>'
                    +     (meta ? '<div class="text-xs text-slate-500 truncate">' + meta + '</div>' : '')
                    +     '<div class="text-xs text-slate-500">Cant: ' + cantidad + ' · Q ' + costo + '</div>'
                    +   '</div>'
                    +   '<div class="flex gap-1 flex-shrink-0 ml-2">'
                    +     botonVincular
                    +     botonCarrito
                    +   '</div>'
                    + '</div>';
            }).join('');
        }

        return header + '<div class="mt-2 space-y-1">' + contenido + '</div>';
    }

    // ==================== ACCIONES DEL LISTADO BODEGA ====================
    function toggleBodegaSeccionProveedor(proveedorId) {
        var state = _getState();
        var p = (state.proveedores || []).find(function (x) { return String(x.id) === String(proveedorId); });
        if (!p) return;
        p._bodegaExpanded = !p._bodegaExpanded;
        // Solo estado visual: NO persistimos en localStorage para no ensuciar appState
        // (pero sí re-renderizamos para reflejar el cambio)
        renderProveedores();
    }

    function vincularMaterialAProveedor(proveedorId, materialId) {
        if (!proveedorId || !materialId) return;
        var state = _getState();
        var material = (state.bodega || []).find(function (x) { return String(x.id) === String(materialId); });
        if (!material) { _toast('⚠️ Material no encontrado', 'warning'); return; }

        // Delegar si bodega.js expone un guardador específico (no lo hace, pero por si acaso)
        var actuales = _getProveedoresDeMaterial(material);
        if (actuales.indexOf(String(proveedorId)) < 0) {
            actuales.push(String(proveedorId));
        }
        _setProveedoresDeMaterial(material, actuales);

        _persistir();
        renderProveedores();
        _toast('🔗 Material vinculado al proveedor', 'success');
    }

    function desvincularMaterialDeProveedor(proveedorId, materialId) {
        if (!proveedorId || !materialId) return;
        var state = _getState();
        var material = (state.bodega || []).find(function (x) { return String(x.id) === String(materialId); });
        if (!material) { _toast('⚠️ Material no encontrado', 'warning'); return; }

        var actuales = _getProveedoresDeMaterial(material)
            .filter(function (pid) { return String(pid) !== String(proveedorId); });
        _setProveedoresDeMaterial(material, actuales);

        _persistir();
        renderProveedores();
        _toast('🔓 Vínculo eliminado', 'info');
    }

    function agregarMaterialAlCarritoDesdeProveedor(proveedorId, materialId) {
        if (!proveedorId || !materialId) return;
        var state = _getState();
        var material = (state.bodega || []).find(function (x) { return String(x.id) === String(materialId); });
        if (!material) { _toast('⚠️ Material no encontrado', 'warning'); return; }

        // Asegurar que el material tenga a este proveedor vinculado
        var actuales = _getProveedoresDeMaterial(material);
        if (actuales.indexOf(String(proveedorId)) < 0) {
            actuales.push(String(proveedorId));
            _setProveedoresDeMaterial(material, actuales);
            _persistir();
        }

        // Delegar al módulo bodega.js si existe
        if (typeof window.agregarMaterialAlCarritoDeProveedor === 'function') {
            try {
                window.agregarMaterialAlCarritoDeProveedor(materialId, proveedorId);
                renderProveedores(); // refrescar el bloque
                return;
            } catch (e) {
                console.warn('[proveedores] agregarMaterialAlCarritoDeProveedor falló, usando fallback:', e);
            }
        }
        // Fallback: agregar directamente al carrito por proveedor
        if (!state.carritoCompras || typeof state.carritoCompras !== 'object') state.carritoCompras = {};
        if (!Array.isArray(state.carritoCompras[proveedorId])) state.carritoCompras[proveedorId] = [];
        var existente = state.carritoCompras[proveedorId].find(function (it) { return String(it.materialId) === String(materialId); });
        if (existente) {
            existente.cantidad = Number(existente.cantidad || 0) + 1;
        } else {
            state.carritoCompras[proveedorId].push({
                materialId: material.id,
                nombre: material.nombre || 'Material',
                referencia: material.referencia || '',
                cantidad: 1,
                costo: Number(material.costo || 0)
            });
        }
        _persistir();
        if (typeof window.renderCarritoCompras === 'function') {
            try { window.renderCarritoCompras(); } catch (e) { console.warn(e); }
        }
        renderProveedores();
        _toast('🛒 Agregado al carrito del proveedor', 'success');
    }

    // ==================== TOGGLE ACORDEÓN PROVEEDOR ====================
    function toggleProveedorCard(id) {
        var card = document.querySelector('.proveedor-card[data-proveedor-id="' + id + '"]');
        if (card) card.classList.toggle('expanded');
    }

    // ==================== MODAL CREAR / EDITAR PROVEEDOR ====================
    function openProveedorModal(id) {
        var state = _getState();
        var p = id ? (state.proveedores || []).find(function (x) { return String(x.id) === String(id); }) : null;

        _showModal(''
            + '<form onsubmit="guardarProveedor(event, \'' + (id || '') + '\')" class="p-5 max-h-[90vh] overflow-y-auto">'
            +   '<h3 class="text-lg font-bold mb-4">' + (id ? '✏️ Editar' : '➕ Nuevo') + ' Proveedor</h3>'
            +   '<div class="space-y-3">'
            +     '<input type="text" name="nombre" required placeholder="Nombre" value="' + _escape(p && p.nombre || '') + '" class="w-full border rounded p-2 text-sm">'
            +     '<input type="text" name="vendedor" placeholder="Vendedor" value="' + _escape(p && p.vendedor || '') + '" class="w-full border rounded p-2 text-sm">'
            +     '<input type="text" name="telefono" placeholder="Teléfono" value="' + _escape(p && p.telefono || '') + '" class="w-full border rounded p-2 text-sm">'
            +     '<input type="email" name="email" placeholder="Email" value="' + _escape(p && p.email || '') + '" class="w-full border rounded p-2 text-sm">'
            +     '<input type="text" name="link" placeholder="Enlace de tienda en línea (opcional)" value="' + _escape(p && p.link || '') + '" class="w-full border rounded p-2 text-sm">'
            +     '<p class="text-[11px] text-slate-500 -mt-1">Si escribes "www.tienda.com" se guardará como "https://www.tienda.com". Solo se permiten enlaces http/https.</p>'
            +   '</div>'
            +   '<div class="mt-5 flex justify-end gap-2">'
            +     '<button type="button" onclick="closeModal()" class="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded">Cancelar</button>'
            +     '<button type="submit" class="px-4 py-2 text-sm bg-primary text-white rounded">Guardar</button>'
            +   '</div>'
            + '</form>'
        );
    }

    // ==================== GUARDAR PROVEEDOR ====================
    function guardarProveedor(e, id) {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        var state = _getState();
        var form = e && e.target ? e.target : null;
        if (!form) return;

        var data = Object.fromEntries(new FormData(form).entries());

        // Normalizar link
        var linkRaw = data.link;
        var linkNormalizado = _normalizarLink(linkRaw);
        // Si el usuario ingresó algo no vacío pero el esquema es inválido,
        // advertir y abortar (nunca guardamos esquemas peligrosos).
        if (linkRaw && String(linkRaw).trim() !== '' && !linkNormalizado) {
            _toast('⚠️ Enlace inválido: solo se permiten http:// o https://', 'warning');
            return;
        }

        if (id) {
            var p = (state.proveedores || []).find(function (x) { return String(x.id) === String(id); });
            if (p) {
                p.nombre = data.nombre;
                p.vendedor = data.vendedor;
                p.telefono = data.telefono;
                p.email = data.email;
                p.link = linkNormalizado;
                // Preserva productos, createdAt, _bodegaExpanded y cualquier
                // otro campo existente (no se tocan).
            }
        } else {
            state.proveedores.push({
                id: _generarId('prov'),
                nombre: data.nombre,
                vendedor: data.vendedor,
                telefono: data.telefono,
                email: data.email,
                link: linkNormalizado,
                productos: [],
                createdAt: Date.now(),
                _bodegaExpanded: false
            });
        }

        _persistir();
        renderProveedores();
        _closeModal();
        _toast('✅ Proveedor guardado', 'success');
    }

    // ==================== ELIMINAR PROVEEDOR ====================
    function eliminarProveedor(id) {
        if (!confirm('¿Eliminar proveedor?')) return;
        var state = _getState();
        state.proveedores = (state.proveedores || []).filter(function (x) { return String(x.id) !== String(id); });

        // Quitar vínculos de este proveedor en materiales de bodega
        (state.bodega || []).forEach(function (m) {
            var act = _getProveedoresDeMaterial(m).filter(function (pid) { return String(pid) !== String(id); });
            if (act.length !== _getProveedoresDeMaterial(m).length) {
                _setProveedoresDeMaterial(m, act);
            }
        });

        // Quitar vínculos de este proveedor en herramientas
        (state.herramientas || []).forEach(function (h) {
            if (!h || typeof h !== 'object') return;
            // Formato nuevo: array proveedoresIds
            if (Array.isArray(h.proveedoresIds)) {
                h.proveedoresIds = h.proveedoresIds.filter(function (pid) {
                    return String(pid) !== String(id);
                });
            }
            // Formato legacy: proveedorId único
            if (h.proveedorId !== undefined && String(h.proveedorId) === String(id)) {
                delete h.proveedorId;
            }
        });

        // Quitar carrito asociado a este proveedor
        if (state.carritoCompras && typeof state.carritoCompras === 'object') {
            delete state.carritoCompras[String(id)];
        }

        _persistir();
        renderProveedores();
        if (typeof window.renderBodega === 'function') {
            try { window.renderBodega(); } catch (e) { console.warn(e); }
        }
        if (typeof window.renderHerramientas === 'function') {
            try { window.renderHerramientas(); } catch (e) { console.warn(e); }
        }
        if (typeof window.renderCarritoCompras === 'function') {
            try { window.renderCarritoCompras(); } catch (e) { console.warn(e); }
        }
        _toast('Proveedor eliminado', 'success');
    }

    // ==================== EXPOSICIÓN GLOBAL ====================
    // Comprobamos si ya existían (para no pisar versiones de otros módulos).
    var exports = {
        renderProveedores: renderProveedores,
        proveedorCardHtml: proveedorCardHtml,
        toggleProveedorCard: toggleProveedorCard,
        openProveedorModal: openProveedorModal,
        guardarProveedor: guardarProveedor,
        eliminarProveedor: eliminarProveedor,
        // NUEVAS acciones del listado colapsable de Bodega
        toggleBodegaSeccionProveedor: toggleBodegaSeccionProveedor,
        vincularMaterialAProveedor: vincularMaterialAProveedor,
        desvincularMaterialDeProveedor: desvincularMaterialDeProveedor,
        agregarMaterialAlCarritoDesdeProveedor: agregarMaterialAlCarritoDesdeProveedor,
        // Utilidad de normalización de enlaces (útil para pruebas/otros módulos)
        normalizarLinkProveedor: _normalizarLink
    };
    Object.keys(exports).forEach(function (k) {
        if (typeof window[k] !== 'function') {
            window[k] = exports[k];
        } else {
            // Ya existía (p.ej. bodega.js pudo haber exportado algo similar). No lo pisamos.
            console.log('[proveedores] window.' + k + ' ya existía; se respeta.');
        }
    });

    // ==================== INICIALIZACIÓN DEFENSIVA ====================
    function _bootstrap() {
        try {
            var tabProv = document.getElementById('tab-proveedores');
            var isVisible = tabProv && !tabProv.classList.contains('hidden');
            if (isVisible) renderProveedores();
        } catch (e) {
            console.warn('[proveedores] bootstrap warn:', e);
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', _bootstrap);
    } else {
        _bootstrap();
    }

    console.log('[proveedores.js] Módulo Proveedores v1.2 cargado correctamente.');
})();