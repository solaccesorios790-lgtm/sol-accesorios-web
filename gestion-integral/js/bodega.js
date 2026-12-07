/* ============================================================
   MÓDULO BODEGA - SISTEMA DE GESTIÓN INTEGRAL (SGI)
   Archivo: gestion-integral/js/bodega.js
   v1.1 - Extraído de sgi.js v5.2
          + campo opcional `link` (tienda en línea) en materiales
          + normalización segura de enlaces (http/https)
          + propagación de `link` a ítems del carrito

   Responsabilidades:
   - Render de materiales de bodega (con referencia/notas y link)
   - Crear / editar / eliminar materiales
   - Vincular N proveedores a un material (múltiples)
   - Agregar materiales al carrito agrupado por proveedor
   - Render del carrito por proveedor (cantidades, quitar, pedido)
   - NO renderiza "Piezas Fabricadas"

   Reglas de robustez:
   - Usa appState, saveToLocalStorage, showToast, showModal,
     closeModal, escapeHtml, formatNumber, generarId, renderAll
     si existen; si no, cae a un fallback seguro.
   - Aliases defensivos: window.guardarEstado, window.openModal,
     window.cargarEstado (solo se definen si no existen).
   - Comprobaciones defensivas en todos los accesos a appState.
   ============================================================ */

(function () {
    'use strict';

    // ==================== HELPERS DEFENSIVOS ====================
    // Referencias al núcleo de sgi.js (con fallback seguro)

    function _toast(msg, tipo) {
        if (typeof window.showToast === 'function') return window.showToast(msg, tipo);
        console.log('[bodega/toast]', tipo || 'info', msg);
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
        const num = Number(n);
        return isFinite(num) ? num.toFixed(2) : '0.00';
    }

    function _generarId(prefijo) {
        if (typeof window.generarId === 'function') return window.generarId(prefijo);
        return `${prefijo}_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
    }

    function _showModal(html) {
        if (typeof window.showModal === 'function') return window.showModal(html);
        // Fallback: abrir el contenedor modal estándar
        const container = document.getElementById('modalContainer');
        const content = document.getElementById('modalContent');
        if (container && content) {
            content.innerHTML = html;
            container.classList.remove('hidden');
        }
    }

    function _closeModal() {
        if (typeof window.closeModal === 'function') return window.closeModal();
        const container = document.getElementById('modalContainer');
        if (container) container.classList.add('hidden');
    }

    function _persistir() {
        // Preferimos saveToLocalStorage del núcleo; si no existe, el alias
        if (typeof window.saveToLocalStorage === 'function') return window.saveToLocalStorage();
        if (typeof window.guardarEstado === 'function') return window.guardarEstado();
    }

    function _getState() {
        if (typeof window.appState === 'object' && window.appState !== null) return window.appState;
        // Fallback: recrear el mínimo para no romper el render
        console.warn('[bodega] appState no disponible aún; creando estado local temporal.');
        if (!window.appState) window.appState = {};
        if (!Array.isArray(window.appState.bodega)) window.appState.bodega = [];
        if (!Array.isArray(window.appState.proveedores)) window.appState.proveedores = [];
        if (!window.appState.carritoCompras || typeof window.appState.carritoCompras !== 'object') {
            window.appState.carritoCompras = {}; // { proveedorId: [items] }
        }
        return window.appState;
    }

    // ==================== ALIASES GLOBALES (compatibilidad) ====================
    // Definir solo si NO existen, para no sobrescribir el núcleo.
    if (typeof window.guardarEstado !== 'function' && typeof window.saveToLocalStorage === 'function') {
        window.guardarEstado = window.saveToLocalStorage;
    }
    if (typeof window.openModal !== 'function' && typeof window.showModal === 'function') {
        window.openModal = window.showModal;
    }

    // ==================== NORMALIZACIÓN DE ENLACE (LINK) ====================
    /**
     * Sanitiza/normaliza un enlace introducido por el usuario.
     *
     * Reglas:
     *   - Vacío / null / undefined -> "".
     *   - Esquema http:// o https:// válido -> se respeta (normalizado).
     *   - Esquema distinto (javascript:, data:, ftp:, file:, etc.) -> "".
     *   - Sin esquema (ej. "www.tienda.com", "tienda.com/p/123") -> antepone "https://".
     *
     * @param {string} raw
     * @returns {string} URL normalizada o "".
     */
    function _normalizarLink(raw) {
        if (raw === null || raw === undefined) return '';
        const str = String(raw).trim();
        if (!str) return '';

        // Detectar esquema existente
        const m = str.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
        if (m) {
            const esquema = m[1].toLowerCase();
            if (esquema !== 'http' && esquema !== 'https') {
                return ''; // Rechazar esquemas inseguros o no permitidos
            }
            try {
                const u = new URL(str);
                if (u.protocol === 'http:' || u.protocol === 'https:') {
                    return u.href;
                }
            } catch (e) {
                return '';
            }
            return '';
        }

        // Sin esquema: anteponer https://
        const conEsquema = 'https://' + str;
        try {
            const u2 = new URL(conEsquema);
            if (u2.protocol !== 'https:') return '';
            return u2.href;
        } catch (e) {
            return '';
        }
    }

    // ==================== MIGRACIÓN / NORMALIZACIÓN ====================
    /**
     * Normaliza el listado de proveedores vinculados de un material.
     * Soporta:
     *   - material.proveedoresIds: string[]  (formato nuevo)
     *   - material.proveedoresVinculados: string[] (posible migración)
     *   - material.proveedorId: string       (formato legacy de 1 solo)
     * Devuelve SIEMPRE un array limpio de strings, sin duplicados.
     */
    function normalizarProveedoresDeMaterial(material) {
        if (!material || typeof material !== 'object') return [];
        const set = new Set();

        if (Array.isArray(material.proveedoresIds)) {
            material.proveedoresIds.forEach(id => { if (id) set.add(String(id)); });
        }
        if (Array.isArray(material.proveedoresVinculados)) {
            material.proveedoresVinculados.forEach(id => { if (id) set.add(String(id)); });
        }
        if (material.proveedorId) {
            set.add(String(material.proveedorId));
        }
        return Array.from(set);
    }

    /**
     * Persiste el array normalizado en material.proveedoresIds
     * y limpia las claves legacy para evitar duplicidad.
     */
    function setProveedoresDeMaterial(material, idsArray) {
        if (!material || typeof material !== 'object') return;
        const limpio = Array.from(new Set((idsArray || []).map(String).filter(Boolean)));
        material.proveedoresIds = limpio;
        // Reflejar en claves legacy para que cualquier consumidor antiguo siga viendo datos:
        if (limpio.length === 1) {
            material.proveedorId = limpio[0];
        } else {
            delete material.proveedorId;
        }
        material.proveedoresVinculados = limpio.slice();
    }

    // ==================== RENDER BODEGA ====================
    /**
     * Renderiza la grilla de materiales de Bodega.
     * NO renderiza "Piezas Fabricadas".
     */
    function renderBodega() {
        const cont = document.getElementById('bodegaContainer');
        if (!cont) return;

        const state = _getState();
        const lista = Array.isArray(state.bodega) ? state.bodega : [];

        // Limpiar explícitamente el contenedor de "Piezas Fabricadas" si existiera
        // en el HTML, para no mostrar datos obsoletos (no lo renderizamos).
        const piezasCont = document.getElementById('piezasFabricadasContainer');
        if (piezasCont) {
            piezasCont.innerHTML = '';
        }

        if (!lista.length) {
            cont.innerHTML = '<div class="proveedor-empty">Sin materiales</div>';
            return;
        }

        cont.innerHTML = lista.map(materialCardHtml).join('');
    }

    /**
     * HTML de la tarjeta de un material de bodega.
     * Incluye: nombre, tipo, medida, referencia/notas, link de tienda
     * (si existe), cantidad, costo, proveedores vinculados (con opción
     * de quitar), y botones:
     * Editar, Eliminar, Vincular a Proveedor, Agregar al Carrito.
     */
    function materialCardHtml(m) {
        if (!m || typeof m !== 'object') return '';
        const proveedoresIds = normalizarProveedoresDeMaterial(m);
        const state = _getState();
        const proveedoresList = Array.isArray(state.proveedores) ? state.proveedores : [];

        const chipsProveedores = proveedoresIds.length
            ? `<div class="clientes-vinculados-list" style="margin-top:.5rem;">
                   ${proveedoresIds.map(pid => {
                       const prov = proveedoresList.find(p => String(p.id) === String(pid));
                       const nombre = prov ? (prov.nombre || 'Proveedor') : `#${pid}`;
                       return `<span class="cliente-vinculado-chip" title="Proveedor vinculado">
                                   🔗 ${_escape(nombre)}
                                   <span class="remove-link"
                                         onclick="quitarVinculoProveedorBodega('${_escape(m.id)}','${_escape(pid)}')"
                                         title="Quitar vínculo">×</span>
                               </span>`;
                   }).join('')}
               </div>`
            : `<p class="text-xs text-slate-400" style="margin-top:.5rem;">Sin proveedor vinculado</p>`;

        const referenciaHtml = (m.referencia && String(m.referencia).trim())
            ? `<p class="text-xs text-slate-600 mb-1">📝 ${_escape(m.referencia)}</p>`
            : '';

        // Enlace de tienda en línea (opcional), sanitizado
        let linkHtml = '';
        if (m.link) {
            const linkSeguro = _normalizarLink(m.link);
            if (linkSeguro) {
                linkHtml = `<p class="text-xs mb-2">
                    🌐 <a href="${_escape(linkSeguro)}"
                          target="_blank"
                          rel="noopener noreferrer"
                          style="color:#0ea5e9;text-decoration:underline;word-break:break-all;">
                        ${_escape(linkSeguro)}
                    </a>
                </p>`;
            }
        }

        return `
            <div class="usuario-card">
                <p class="font-semibold text-slate-800 mb-1">${_escape(m.nombre || 'Material')}</p>
                <p class="text-xs text-slate-500 mb-2">${_escape(m.tipo || '')}${m.medida ? ' · ' + _escape(m.medida) : ''}</p>
                ${referenciaHtml}
                ${linkHtml}
                <p class="text-xs text-slate-700 mb-2">
                    Cantidad: ${Number(m.cantidad || 0)} · Q ${_formatNumber(m.costo || 0)}
                </p>
                ${chipsProveedores}
                <div class="flex gap-2 mt-3 flex-wrap">
                    <button onclick="openBodegaModal('${_escape(m.id)}')"
                            class="text-xs bg-slate-200 px-2 py-1 rounded"
                            title="Editar material">✏️ Editar</button>
                    <button onclick="eliminarMaterialBodega('${_escape(m.id)}')"
                            class="text-xs bg-red-100 text-red-600 px-2 py-1 rounded"
                            title="Eliminar material">🗑️ Eliminar</button>
                    <button onclick="openVincularProveedorBodegaModal('${_escape(m.id)}')"
                            class="text-xs bg-amber-100 text-amber-700 px-2 py-1 rounded"
                            title="Vincular a proveedor(es)">🔗 Vincular</button>
                    <button onclick="agregarMaterialAlCarrito('${_escape(m.id)}')"
                            class="text-xs bg-emerald-100 text-emerald-700 px-2 py-1 rounded"
                            title="Agregar al carrito">🛒 Al carrito</button>
                </div>
            </div>
        `;
    }

    // ==================== MODAL CREAR / EDITAR MATERIAL ====================
    /**
     * Abre el modal de creación/edición de material.
     * @param {string} [id] - ID del material a editar. Si se omite, crea uno nuevo.
     */
    function openBodegaModal(id) {
        const state = _getState();
        const lista = Array.isArray(state.bodega) ? state.bodega : [];
        const m = id ? lista.find(x => String(x.id) === String(id)) : null;

        _showModal(`
            <form onsubmit="guardarMaterialBodega(event, '${_escape(id || '')}')"
                  class="p-5 max-h-[90vh] overflow-y-auto">
                <h3 class="text-lg font-bold mb-4">${id ? '✏️ Editar' : '➕ Nuevo'} Material de Bodega</h3>
                <div class="space-y-3">
                    <input type="text" name="nombre" required placeholder="Nombre del material"
                           value="${_escape(m?.nombre || '')}"
                           class="w-full border rounded p-2 text-sm">
                    <input type="text" name="tipo" placeholder="Tipo (ej: Aluminio, Acero)"
                           value="${_escape(m?.tipo || '')}"
                           class="w-full border rounded p-2 text-sm">
                    <input type="text" name="medida" placeholder="Medida (ej: 20x40mm)"
                           value="${_escape(m?.medida || '')}"
                           class="w-full border rounded p-2 text-sm">
                    <input type="text" name="referencia" placeholder="Referencia / Notas (ej: Standar embudos)"
                           value="${_escape(m?.referencia || '')}"
                           class="w-full border rounded p-2 text-sm">
                    <input type="text" name="link" placeholder="Enlace del producto en tienda en línea (opcional)"
                           value="${_escape(m?.link || '')}"
                           class="w-full border rounded p-2 text-sm">
                    <p class="text-[11px] text-slate-500 -mt-1">
                        Si escribes "www.tienda.com/producto" se guardará como "https://www.tienda.com/producto".
                        Solo se permiten enlaces http/https.
                    </p>
                    <div class="grid grid-cols-2 gap-2">
                        <input type="number" name="cantidad" placeholder="Cantidad" step="any" min="0"
                               value="${m?.cantidad ?? 0}"
                               class="w-full border rounded p-2 text-sm">
                        <input type="number" name="costo" placeholder="Costo" step="0.01" min="0"
                               value="${m?.costo ?? 0}"
                               class="w-full border rounded p-2 text-sm">
                    </div>
                </div>
                <div class="mt-5 flex justify-end gap-2">
                    <button type="button" onclick="closeModal()"
                            class="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded">Cancelar</button>
                    <button type="submit"
                            class="px-4 py-2 text-sm bg-primary text-white rounded">Guardar</button>
                </div>
            </form>
        `);
    }

    // ==================== GUARDAR MATERIAL ====================
    function guardarMaterialBodega(e, id) {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        const state = _getState();
        if (!Array.isArray(state.bodega)) state.bodega = [];

        const form = e && e.target ? e.target : null;
        if (!form) { _toast('⚠️ No se recibió el formulario', 'warning'); return; }

        const data = Object.fromEntries(new FormData(form).entries());

        // Normalizar y validar link
        const linkRaw = data.link;
        const linkNormalizado = _normalizarLink(linkRaw);
        if (linkRaw && String(linkRaw).trim() !== '' && !linkNormalizado) {
            _toast('⚠️ Enlace inválido: solo se permiten http:// o https://', 'warning');
            return;
        }

        const payload = {
            nombre: (data.nombre || '').trim(),
            tipo: (data.tipo || '').trim(),
            medida: (data.medida || '').trim(),
            referencia: (data.referencia || '').trim(),
            link: linkNormalizado,
            cantidad: parseFloat(data.cantidad) || 0,
            costo: parseFloat(data.costo) || 0
        };

        if (!payload.nombre) {
            _toast('⚠️ El nombre es obligatorio', 'warning');
            return;
        }

        if (id) {
            const m = state.bodega.find(x => String(x.id) === String(id));
            if (m) {
                // Preservar proveedoresIds y createdAt (no se tocan aquí)
                const proveedoresPrevios = normalizarProveedoresDeMaterial(m);
                Object.assign(m, payload);
                m.updatedAt = Date.now();
                // Asegurar que los vínculos se mantengan consistentes
                setProveedoresDeMaterial(m, proveedoresPrevios);
            }
        } else {
            state.bodega.push({
                id: _generarId('bod'),
                ...payload,
                proveedoresIds: [],
                createdAt: Date.now()
            });
        }

        _persistir();
        renderBodega();
        _closeModal();
        _toast('✅ Material guardado', 'success');
    }

    // ==================== ELIMINAR MATERIAL ====================
    function eliminarMaterialBodega(id) {
        if (!id) return;
        if (!confirm('¿Eliminar material de bodega?')) return;

        const state = _getState();
        state.bodega = (Array.isArray(state.bodega) ? state.bodega : [])
            .filter(x => String(x.id) !== String(id));

        // También lo quitamos de cualquier carrito por proveedor
        if (state.carritoCompras && typeof state.carritoCompras === 'object') {
            Object.keys(state.carritoCompras).forEach(provId => {
                const arr = state.carritoCompras[provId];
                if (Array.isArray(arr)) {
                    state.carritoCompras[provId] = arr.filter(it => String(it.materialId) !== String(id));
                    if (!state.carritoCompras[provId].length) delete state.carritoCompras[provId];
                }
            });
        }

        _persistir();
        renderBodega();
        renderCarritoCompras();
        _toast('Material eliminado', 'success');
    }

    // ==================== VINCULAR PROVEEDORES (MÚLTIPLES) ====================
    /**
     * Abre el modal para vincular uno o varios proveedores al material.
     * Marca con checkboxes los proveedores ya vinculados.
     */
    function openVincularProveedorBodegaModal(id) {
        if (!id) return;
        const state = _getState();
        const lista = Array.isArray(state.bodega) ? state.bodega : [];
        const m = lista.find(x => String(x.id) === String(id));
        if (!m) { _toast('⚠️ Material no encontrado', 'warning'); return; }

        const proveedoresList = Array.isArray(state.proveedores) ? state.proveedores : [];
        const yaVinculados = new Set(normalizarProveedoresDeMaterial(m));

        if (!proveedoresList.length) {
            _showModal(`
                <div class="p-5">
                    <h3 class="text-lg font-bold mb-4">🔗 Vincular Proveedor</h3>
                    <p class="text-sm text-slate-600 mb-4">
                        No hay proveedores registrados. Crea uno primero en la pestaña <b>Proveedores</b>.
                    </p>
                    <div class="text-right">
                        <button onclick="closeModal()"
                                class="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded">Cerrar</button>
                    </div>
                </div>
            `);
            return;
        }

        _showModal(`
            <form onsubmit="guardarVinculosProveedorBodega(event, '${_escape(id)}')"
                  class="p-5 max-h-[90vh] overflow-y-auto">
                <h3 class="text-lg font-bold mb-2">🔗 Vincular Proveedores</h3>
                <p class="text-xs text-slate-500 mb-3">Material: <b>${_escape(m.nombre || '')}</b></p>
                <div class="space-y-1 max-h-80 overflow-y-auto border rounded p-2">
                    ${proveedoresList.map(p => `
                        <label class="permiso-checkbox">
                            <input type="checkbox" name="proveedores" value="${_escape(p.id)}"
                                   ${yaVinculados.has(String(p.id)) ? 'checked' : ''}>
                            <span>${_escape(p.nombre || 'Proveedor')}
                                  ${p.vendedor ? `<span class="text-xs text-slate-400">— ${_escape(p.vendedor)}</span>` : ''}
                            </span>
                        </label>
                    `).join('')}
                </div>
                <div class="mt-5 flex justify-end gap-2">
                    <button type="button" onclick="closeModal()"
                            class="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded">Cancelar</button>
                    <button type="submit"
                            class="px-4 py-2 text-sm bg-amber-500 text-white rounded">Guardar Vínculos</button>
                </div>
            </form>
        `);
    }

    /**
     * Guarda los vínculos seleccionados (checkboxes) del modal.
     */
    function guardarVinculosProveedorBodega(e, id) {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        const state = _getState();
        const lista = Array.isArray(state.bodega) ? state.bodega : [];
        const m = lista.find(x => String(x.id) === String(id));
        if (!m) { _toast('⚠️ Material no encontrado', 'warning'); return; }

        const form = e && e.target ? e.target : null;
        if (!form) return;

        const seleccionados = Array.from(
            form.querySelectorAll('input[name="proveedores"]:checked')
        ).map(inp => String(inp.value)).filter(Boolean);

        setProveedoresDeMaterial(m, seleccionados);

        _persistir();
        renderBodega();
        _closeModal();
        _toast(`✅ ${seleccionados.length} proveedor(es) vinculado(s)`, 'success');
    }

    /**
     * Quita un vínculo específico (chip ×).
     */
    function quitarVinculoProveedorBodega(materialId, proveedorId) {
        if (!materialId || !proveedorId) return;
        const state = _getState();
        const lista = Array.isArray(state.bodega) ? state.bodega : [];
        const m = lista.find(x => String(x.id) === String(materialId));
        if (!m) return;

        const actuales = normalizarProveedoresDeMaterial(m)
            .filter(pid => String(pid) !== String(proveedorId));

        setProveedoresDeMaterial(m, actuales);

        _persistir();
        renderBodega();
        _toast('🔗 Vínculo eliminado', 'info');
    }

    // ==================== CARRITO POR PROVEEDOR ====================
    /**
     * Asegura la estructura del carrito en appState.
     * Estructura: appState.carritoCompras = { [proveedorId]: [ {materialId, nombre, referencia, link, cantidad, costo} ] }
     */
    function _ensureCarrito(state) {
        if (!state.carritoCompras || typeof state.carritoCompras !== 'object') {
            state.carritoCompras = {};
        }
        return state.carritoCompras;
    }

    /**
     * Agrega un material al carrito.
     * - 1 proveedor vinculado  → directo a ese proveedor
     * - N proveedores          → pregunta a cuál agregarlo
     * - 0 proveedores          → aviso + abre modal de vinculación
     */
    function agregarMaterialAlCarrito(materialId) {
        if (!materialId) return;
        const state = _getState();
        const lista = Array.isArray(state.bodega) ? state.bodega : [];
        const m = lista.find(x => String(x.id) === String(materialId));
        if (!m) { _toast('⚠️ Material no encontrado', 'warning'); return; }

        const vinculados = normalizarProveedoresDeMaterial(m);

        if (vinculados.length === 0) {
            _toast('⚠️ Este material no tiene proveedor vinculado', 'warning');
            openVincularProveedorBodegaModal(materialId);
            return;
        }

        if (vinculados.length === 1) {
            _addAlCarritoDeProveedor(m, vinculados[0]);
            return;
        }

        // Varios proveedores: preguntar a cuál enviar
        const proveedoresList = Array.isArray(state.proveedores) ? state.proveedores : [];
        _showModal(`
            <div class="p-5">
                <h3 class="text-lg font-bold mb-2">🛒 ¿A qué proveedor?</h3>
                <p class="text-xs text-slate-500 mb-3">Material: <b>${_escape(m.nombre || '')}</b></p>
                <div class="space-y-2">
                    ${vinculados.map(pid => {
                        const prov = proveedoresList.find(p => String(p.id) === String(pid));
                        const nombre = prov ? (prov.nombre || 'Proveedor') : `#${pid}`;
                        return `
                            <button onclick="agregarMaterialAlCarritoDeProveedor('${_escape(m.id)}','${_escape(pid)}')"
                                    class="w-full text-left p-3 bg-slate-50 hover:bg-slate-100 rounded border">
                                <p class="font-medium text-slate-800">🔗 ${_escape(nombre)}</p>
                            </button>
                        `;
                    }).join('')}
                </div>
                <div class="mt-4 text-right">
                    <button onclick="closeModal()"
                            class="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded">Cancelar</button>
                </div>
            </div>
        `);
    }

    /**
     * Fuerza el agregado al carrito de un proveedor específico (para el modal anterior
     * y también expuesto globalmente por si se necesita).
     */
    function agregarMaterialAlCarritoDeProveedor(materialId, proveedorId) {
        if (!materialId || !proveedorId) return;
        const state = _getState();
        const lista = Array.isArray(state.bodega) ? state.bodega : [];
        const m = lista.find(x => String(x.id) === String(materialId));
        if (!m) return;

        _addAlCarritoDeProveedor(m, proveedorId);
        _closeModal();
    }

    function _addAlCarritoDeProveedor(material, proveedorId) {
        const state = _getState();
        const carrito = _ensureCarrito(state);
        const pid = String(proveedorId);
        if (!Array.isArray(carrito[pid])) carrito[pid] = [];

        const existente = carrito[pid].find(it => String(it.materialId) === String(material.id));
        if (existente) {
            existente.cantidad = Number(existente.cantidad || 0) + 1;
            // Refrescar metadatos (link puede haberse actualizado)
            if (material.link) existente.link = material.link;
        } else {
            carrito[pid].push({
                materialId: material.id,
                nombre: material.nombre || 'Material',
                referencia: material.referencia || '',
                link: material.link || '',
                cantidad: 1,
                costo: Number(material.costo || 0)
            });
        }

        _persistir();
        renderCarritoCompras();
        _toast('🛒 Agregado al carrito', 'success');
    }

    /**
     * Cambia la cantidad de un ítem del carrito.
     */
    function cambiarCantidadCarrito(proveedorId, materialId, nuevaCantidad) {
        const state = _getState();
        const carrito = _ensureCarrito(state);
        const pid = String(proveedorId);
        if (!Array.isArray(carrito[pid])) return;

        const it = carrito[pid].find(x => String(x.materialId) === String(materialId));
        if (!it) return;

        const n = parseFloat(nuevaCantidad);
        if (!isFinite(n) || n <= 0) {
            // Si se pone 0 o inválido, eliminar
            quitarDelCarrito(proveedorId, materialId);
            return;
        }
        it.cantidad = n;
        _persistir();
        renderCarritoCompras();
    }

    /**
     * Elimina un ítem del carrito.
     */
    function quitarDelCarrito(proveedorId, materialId) {
        const state = _getState();
        const carrito = _ensureCarrito(state);
        const pid = String(proveedorId);
        if (!Array.isArray(carrito[pid])) return;

        carrito[pid] = carrito[pid].filter(x => String(x.materialId) !== String(materialId));
        if (!carrito[pid].length) delete carrito[pid];

        _persistir();
        renderCarritoCompras();
        _toast('🗑️ Ítem quitado del carrito', 'info');
    }

    /**
     * Envía el pedido al proveedor (WhatsApp si tiene teléfono).
     * Reutiliza `enviarWhatsApp` del núcleo si existe.
     * El mensaje incluye el link del producto si existe.
     */
    function enviarPedidoProveedor(proveedorId) {
        const state = _getState();
        const carrito = _ensureCarrito(state);
        const pid = String(proveedorId);
        const items = carrito[pid] || [];
        if (!items.length) { _toast('⚠️ Carrito vacío', 'warning'); return; }

        const proveedoresList = Array.isArray(state.proveedores) ? state.proveedores : [];
        const prov = proveedoresList.find(p => String(p.id) === pid);
        const nombreProv = prov ? (prov.nombre || 'Proveedor') : `#${pid}`;
        const telefono = prov ? (prov.telefono || '') : '';

        const lineas = items.map(it => {
            let linea = `• ${it.nombre}`;
            if (it.referencia) linea += ` (${it.referencia})`;
            linea += ` — Cant: ${it.cantidad} — Q ${_formatNumber(it.costo * it.cantidad)}`;
            if (it.link) linea += ` — ${it.link}`;
            return linea;
        }).join('\n');
        const total = items.reduce((s, it) => s + Number(it.costo || 0) * Number(it.cantidad || 0), 0);
        const mensaje = `Hola ${nombreProv}, quiero hacer el siguiente pedido:\n${lineas}\nTotal estimado: Q ${_formatNumber(total)}`;

        if (typeof window.enviarWhatsApp === 'function' && telefono) {
            window.enviarWhatsApp(telefono, mensaje);
        } else {
            // Fallback: mostrar el mensaje en un modal
            _showModal(`
                <div class="p-5 max-h-[90vh] overflow-y-auto">
                    <h3 class="text-lg font-bold mb-2">📤 Pedido para ${_escape(nombreProv)}</h3>
                    <pre class="text-xs whitespace-pre-wrap bg-slate-50 border rounded p-3">${_escape(mensaje)}</pre>
                    <div class="mt-4 text-right">
                        <button onclick="closeModal()"
                                class="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded">Cerrar</button>
                    </div>
                </div>
            `);
            _toast('ℹ️ Proveedor sin teléfono; se muestra el pedido', 'info');
        }
    }

    /**
     * Renderiza el carrito agrupado por proveedor.
     * Cada ítem muestra un enlace clicable al producto si tiene `link`.
     */
    function renderCarritoCompras() {
        const cont = document.getElementById('carritoComprasContainer');
        if (!cont) return;

        const state = _getState();
        const carrito = _ensureCarrito(state);
        const proveedoresList = Array.isArray(state.proveedores) ? state.proveedores : [];
        const proveedorIds = Object.keys(carrito || {});

        if (!proveedorIds.length) {
            cont.innerHTML = '<div class="proveedor-empty">Carrito vacío</div>';
            return;
        }

        cont.innerHTML = proveedorIds.map(pid => {
            const items = carrito[pid] || [];
            if (!items.length) return '';
            const prov = proveedoresList.find(p => String(p.id) === String(pid));
            const nombreProv = prov ? (prov.nombre || 'Proveedor') : `#${pid}`;
            const total = items.reduce((s, it) => s + Number(it.costo || 0) * Number(it.cantidad || 0), 0);

            const itemsHtml = items.map(it => {
                const linkSeguro = it.link ? _normalizarLink(it.link) : '';
                const linkHtml = linkSeguro
                    ? `<a href="${_escape(linkSeguro)}"
                          target="_blank"
                          rel="noopener noreferrer"
                          class="text-[11px] text-primary hover:underline ml-1"
                          title="Abrir producto">🔗</a>`
                    : '';
                return `
                <div class="carrito-item">
                    <span class="flex-1 min-w-0 truncate">
                        ${_escape(it.nombre)}
                        ${it.referencia ? `<span class="text-slate-400">— ${_escape(it.referencia)}</span>` : ''}
                        ${linkHtml}
                    </span>
                    <input type="number" min="0" step="any"
                           value="${Number(it.cantidad || 0)}"
                           onchange="cambiarCantidadCarrito('${_escape(pid)}','${_escape(it.materialId)}', this.value)"
                           class="producto-qty">
                    <span class="text-xs text-slate-600 whitespace-nowrap">Q ${_formatNumber(it.costo || 0)}</span>
                    <button onclick="quitarDelCarrito('${_escape(pid)}','${_escape(it.materialId)}')"
                            class="text-red-400 hover:text-red-600 text-xs"
                            title="Quitar">🗑️</button>
                </div>
            `;
            }).join('');

            return `
                <div class="carrito-proveedor">
                    <div class="carrito-proveedor-header">
                        <span>🔗 ${_escape(nombreProv)}</span>
                        <span class="text-xs text-slate-500">${items.length} ítem(s) · Q ${_formatNumber(total)}</span>
                    </div>
                    <div class="carrito-proveedor-body">
                        ${itemsHtml}
                        <div class="mt-3 text-right">
                            <button onclick="enviarPedidoProveedor('${_escape(pid)}')"
                                    class="btn-pedido">
                                📤 Enviar Pedido
                            </button>
                        </div>
                    </div>
                </div>
            `;
        }).join('');
    }

    // ==================== EXPOSICIÓN GLOBAL ====================
    window.renderBodega = renderBodega;
    window.openBodegaModal = openBodegaModal;
    window.guardarMaterialBodega = guardarMaterialBodega;
    window.eliminarMaterialBodega = eliminarMaterialBodega;
    window.openVincularProveedorBodegaModal = openVincularProveedorBodegaModal;
    window.guardarVinculosProveedorBodega = guardarVinculosProveedorBodega;
    window.quitarVinculoProveedorBodega = quitarVinculoProveedorBodega;
    window.agregarMaterialAlCarrito = agregarMaterialAlCarrito;
    window.agregarMaterialAlCarritoDeProveedor = agregarMaterialAlCarritoDeProveedor;
    window.cambiarCantidadCarrito = cambiarCantidadCarrito;
    window.quitarDelCarrito = quitarDelCarrito;
    window.enviarPedidoProveedor = enviarPedidoProveedor;
    window.renderCarritoCompras = renderCarritoCompras;
    // Utilidad de normalización (útil para pruebas/otros módulos)
    window.normalizarLinkBodega = _normalizarLink;

    // Alias legacy para compatibilidad con llamadas antiguas de sgi.js
    // (por si quedó algún onclick con nombres antiguos)
    if (typeof window.eliminarMaterial !== 'function') {
        window.eliminarMaterial = eliminarMaterialBodega;
    }
    if (typeof window.saveMaterial !== 'function') {
        window.saveMaterial = guardarMaterialBodega;
    }

    // ==================== INICIALIZACIÓN ====================
    function _bootstrap() {
        // Si el DOM ya tiene los contenedores, hacemos un render inicial defensivo
        // (sin pisar lo que sgi.js pueda haber renderizado; render* son idempotentes).
        try {
            if (document.getElementById('bodegaContainer')) renderBodega();
            if (document.getElementById('carritoComprasContainer')) renderCarritoCompras();
        } catch (e) {
            console.warn('[bodega] bootstrap warn:', e);
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', _bootstrap);
    } else {
        _bootstrap();
    }

    console.log('[bodega.js] Módulo Bodega v1.1 cargado correctamente.');
})();