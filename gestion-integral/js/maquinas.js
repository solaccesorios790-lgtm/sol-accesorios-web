/* ============================================================
   MÓDULO MÁQUINAS - SISTEMA DE GESTIÓN INTEGRAL (SGI)
   Archivo: gestion-integral/js/maquinas.js
   v1.0 - Extraído de sgi.js v5.2 + componentes/pasos/mejoras

   Estructura normalizada de cada máquina en appState.maquinasConfig:
   {
     id: string,
     name: string,
     status: string,              // "Libre" | "Ocupada" | ...
     componentes: [               // 🆕 sección Componentes
       { id, tipo, nombre, potencia, unidad, detalle }
     ],
     configuracionPasos: [        // 🆕 Configuración de pasos por eje
       { id, eje, pasos, unidad, nota }
     ],
     mejoras: [                   // 🆕 Historial de mejoras realizadas
       { id, titulo, descripcion, fecha, notas }
     ],
     bitacora: [                  // 📓 Bitácora existente (se preserva)
       { id, fecha, texto }
     ]
   }

   REGLAS DE COEXISTENCIA CON sgi.js:
   - NO redeclara appState, showToast, showModal, closeModal,
     saveToLocalStorage, escapeHtml, formatNumber, generarId,
     DEFINITIONS.
   - Migra de forma segura máquinas antiguas (solo name/status) al
     formato extendido sin perder datos.
   - Expone en window sin pisar funciones que ya existan.
   ============================================================ */

(function () {
    'use strict';

    // ==================== HELPERS DEFENSIVOS ====================
    function _toast(msg, tipo) {
        if (typeof window.showToast === 'function') return window.showToast(msg, tipo);
        console.log('[maquinas/toast]', tipo || 'info', msg);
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
            if (!Array.isArray(window.appState.maquinasConfig)) window.appState.maquinasConfig = [];
            return window.appState;
        }
        console.warn('[maquinas] appState no disponible; usando objeto temporal.');
        if (!window.appState) window.appState = {};
        if (!Array.isArray(window.appState.maquinasConfig)) window.appState.maquinasConfig = [];
        return window.appState;
    }

    // ==================== NORMALIZACIÓN / MIGRACIÓN ====================
    /**
     * Normaliza una máquina al formato extendido con arrays seguros.
     * Migra desde formatos antiguos ({id, name, status}) sin perder datos.
     * Si no había `bitacora`, se crea vacía.
     * Los campos `ejes` (si existían como array de strings) se mapean a
     * `configuracionPasos` para no perder información.
     */
    function _normalizarMaquina(m) {
        if (!m || typeof m !== 'object') return null;
        var copia = Object.assign({}, m);

        copia.id = copia.id || _generarId('maq');
        copia.name = copia.name || copia.nombre || 'Máquina';
        copia.status = copia.status || copia.estado || 'Libre';

        if (!Array.isArray(copia.componentes)) copia.componentes = [];
        copia.componentes = copia.componentes
            .map(function (c) {
                if (!c || typeof c !== 'object') return null;
                return {
                    id: c.id || _generarId('comp'),
                    tipo: c.tipo || '',
                    nombre: c.nombre || '',
                    potencia: (c.potencia !== undefined && c.potencia !== null) ? Number(c.potencia) || 0 : 0,
                    unidad: c.unidad || '',
                    detalle: c.detalle || ''
                };
            }).filter(Boolean);

        if (!Array.isArray(copia.configuracionPasos)) {
            // Migración desde `ejes` antiguos (array de strings/objects)
            if (Array.isArray(copia.ejes)) {
                copia.configuracionPasos = copia.ejes.map(function (e) {
                    if (typeof e === 'string') {
                        return {
                            id: _generarId('paso'),
                            eje: e,
                            pasos: 0,
                            unidad: 'pasos/mm',
                            nota: ''
                        };
                    }
                    if (e && typeof e === 'object') {
                        return {
                            id: e.id || _generarId('paso'),
                            eje: e.eje || e.name || '',
                            pasos: Number(e.pasos) || 0,
                            unidad: e.unidad || 'pasos/mm',
                            nota: e.nota || e.detalle || ''
                        };
                    }
                    return null;
                }).filter(Boolean);
            } else {
                copia.configuracionPasos = [];
            }
        } else {
            copia.configuracionPasos = copia.configuracionPasos
                .map(function (p) {
                    if (!p || typeof p !== 'object') return null;
                    return {
                        id: p.id || _generarId('paso'),
                        eje: p.eje || '',
                        pasos: Number(p.pasos) || 0,
                        unidad: p.unidad || 'pasos/mm',
                        nota: p.nota || ''
                    };
                }).filter(Boolean);
        }

        if (!Array.isArray(copia.mejoras)) copia.mejoras = [];
        copia.mejoras = copia.mejoras
            .map(function (mj) {
                if (!mj || typeof mj !== 'object') return null;
                return {
                    id: mj.id || _generarId('mej'),
                    titulo: mj.titulo || '',
                    descripcion: mj.descripcion || '',
                    fecha: mj.fecha || (mj.createdAt ? new Date(mj.createdAt).toISOString() : ''),
                    notas: mj.notas || ''
                };
            }).filter(Boolean);

        if (!Array.isArray(copia.bitacora)) copia.bitacora = [];
        copia.bitacora = copia.bitacora
            .map(function (b) {
                if (!b || typeof b !== 'object') return null;
                return {
                    id: b.id || _generarId('bit'),
                    fecha: b.fecha || (b.createdAt ? new Date(b.createdAt).toISOString() : ''),
                    texto: b.texto || ''
                };
            }).filter(Boolean);

        // Limpieza: elimina la clave legacy `ejes` tras migrar
        delete copia.ejes;

        return copia;
    }

    function _normalizarTodas() {
        var st = _getState();
        st.maquinasConfig = (st.maquinasConfig || [])
            .map(_normalizarMaquina)
            .filter(Boolean);
    }

    function _getMaquina(id) {
        var st = _getState();
        return (st.maquinasConfig || []).find(function (x) {
            return String(x.id) === String(id);
        });
    }

    // ==================== RENDER PRINCIPAL ====================
    function renderMaquinas() {
        var cont = document.getElementById('maquinasContainer');
        if (!cont) return;

        _normalizarTodas();
        var st = _getState();
        var lista = st.maquinasConfig || [];

        if (!lista.length) {
            cont.innerHTML = '<div class="proveedor-empty">Sin máquinas</div>';
            return;
        }

        cont.innerHTML = lista.map(_maquinaCardHtml).join('');
    }

    function _maquinaCardHtml(m) {
        if (!m || typeof m !== 'object') return '';
        var id = _escape(m.id);

        return ''
            + '<div class="maquina-card mb-3" data-maquina-id="' + id + '">'
            // ---- Header ----
            +   '<div class="maquina-header" onclick="toggleMaquinaCard(\'' + id + '\')">'
            +     '<div class="flex items-center gap-3">'
            +       '<span class="text-lg">⚙️</span>'
            +       '<div>'
            +         '<p class="font-semibold text-slate-800">' + _escape(m.name) + '</p>'
            +         '<p class="text-xs text-slate-500">' + _escape(m.status) + '</p>'
            +       '</div>'
            +     '</div>'
            +     '<div class="proveedor-acciones">'
            +       '<button onclick="event.stopPropagation();openMaquinaModal(\'' + id + '\')" title="Editar">✏️</button>'
            +       '<button class="danger" onclick="event.stopPropagation();eliminarMaquina(\'' + id + '\')" title="Eliminar">🗑️</button>'
            +     '</div>'
            +   '</div>'
            // ---- Body ----
            +   '<div class="maquina-body">'
            +     '<p class="text-xs text-slate-500 mb-3">ID: ' + _escape(m.id) + '</p>'

            // 🆕 Componentes
            +     '<div class="proveedor-seccion">'
            +       '<h4>🔩 Componentes '
            +         '<button type="button" onclick="openComponenteModal(\'' + id + '\')" class="text-xs bg-primary text-white px-2 py-0.5 rounded">+ Añadir</button>'
            +       '</h4>'
            +       (m.componentes.length
                    ? m.componentes.map(function (c) { return _componenteItemHtml(m.id, c); }).join('')
                    : '<p class="text-xs text-slate-400">Sin componentes</p>')
            +     '</div>'

            // 🆕 Configuración de Pasos
            +     '<div class="proveedor-seccion">'
            +       '<h4>📐 Configuración de Pasos '
            +         '<button type="button" onclick="openPasoModal(\'' + id + '\')" class="text-xs bg-primary text-white px-2 py-0.5 rounded">+ Añadir</button>'
            +       '</h4>'
            +       (m.configuracionPasos.length
                    ? m.configuracionPasos.map(function (p) { return _pasoItemHtml(m.id, p); }).join('')
                    : '<p class="text-xs text-slate-400">Sin configuración de pasos</p>')
            +     '</div>'

            // 🆕 Mejoras realizadas
            +     '<div class="proveedor-seccion">'
            +       '<h4>🛠️ Mejoras Realizadas '
            +         '<button type="button" onclick="openMejoraModal(\'' + id + '\')" class="text-xs bg-primary text-white px-2 py-0.5 rounded">+ Añadir</button>'
            +       '</h4>'
            +       (m.mejoras.length
                    ? m.mejoras.map(function (mj) { return _mejoraItemHtml(m.id, mj); }).join('')
                    : '<p class="text-xs text-slate-400">Sin mejoras registradas</p>')
            +     '</div>'

            // 📓 Bitácora (existente, se preserva)
            +     '<div class="proveedor-seccion">'
            +       '<h4>📓 Bitácora '
            +         '<button type="button" onclick="openBitacoraModal(\'' + id + '\')" class="text-xs bg-primary text-white px-2 py-0.5 rounded">+ Añadir</button>'
            +       '</h4>'
            +       (m.bitacora.length
                    ? m.bitacora.map(function (b) {
                        return ''
                            + '<div class="bitacora-entry">'
                            +   '<div class="bitacora-fecha">' + _escape(b.fecha || '') + '</div>'
                            +   '<div>' + _escape(b.texto || '') + '</div>'
                            +   '<button type="button" onclick="eliminarBitacoraEntry(\'' + id + '\',\'' + _escape(b.id) + '\')" class="text-red-400 hover:text-red-600 text-xs mt-1">🗑️</button>'
                            + '</div>';
                    }).join('')
                    : '<p class="text-xs text-slate-400">Sin entradas</p>')
            +     '</div>'

            +   '</div>'
            + '</div>';
    }

    function _componenteItemHtml(maquinaId, c) {
        var potenciaTxt = c.potencia
            ? ' · ' + _formatNumber(c.potencia) + (c.unidad ? ' ' + _escape(c.unidad) : '')
            : (c.unidad ? ' · ' + _escape(c.unidad) : '');
        return ''
            + '<div class="eje-item">'
            +   '<span class="flex-1 min-w-0">'
            +     '<strong>' + _escape(c.tipo || c.nombre || '') + '</strong>'
            +     (c.tipo && c.nombre ? ' — ' + _escape(c.nombre) : '')
            +     potenciaTxt
            +     (c.detalle ? ' · ' + _escape(c.detalle) : '')
            +   '</span>'
            +   '<button type="button" onclick="openComponenteModal(\'' + _escape(maquinaId) + '\',\'' + _escape(c.id) + '\')" class="text-xs bg-slate-200 px-2 py-1 rounded">✏️</button>'
            +   '<button type="button" onclick="eliminarComponente(\'' + _escape(maquinaId) + '\',\'' + _escape(c.id) + '\')" class="text-xs bg-red-100 text-red-600 px-2 py-1 rounded">🗑️</button>'
            + '</div>';
    }

    function _pasoItemHtml(maquinaId, p) {
        return ''
            + '<div class="eje-item">'
            +   '<span class="eje-paso">' + _escape(p.eje || '?') + '</span>'
            +   '<span class="flex-1 min-w-0">'
            +     _formatNumber(p.pasos || 0) + ' ' + _escape(p.unidad || '')
            +     (p.nota ? ' · ' + _escape(p.nota) : '')
            +   '</span>'
            +   '<button type="button" onclick="openPasoModal(\'' + _escape(maquinaId) + '\',\'' + _escape(p.id) + '\')" class="text-xs bg-slate-200 px-2 py-1 rounded">✏️</button>'
            +   '<button type="button" onclick="eliminarPaso(\'' + _escape(maquinaId) + '\',\'' + _escape(p.id) + '\')" class="text-xs bg-red-100 text-red-600 px-2 py-1 rounded">🗑️</button>'
            + '</div>';
    }

    function _mejoraItemHtml(maquinaId, mj) {
        return ''
            + '<div class="perfil-material">'
            +   '<span class="flex-1 min-w-0">'
            +     '<strong>' + _escape(mj.titulo || '') + '</strong>'
            +     (mj.fecha ? ' · ' + _escape(mj.fecha) : '')
            +     (mj.descripcion ? '<div class="text-xs text-slate-600">' + _escape(mj.descripcion) + '</div>' : '')
            +     (mj.notas ? '<div class="text-xs text-slate-500">📝 ' + _escape(mj.notas) + '</div>' : '')
            +   '</span>'
            +   '<button type="button" onclick="openMejoraModal(\'' + _escape(maquinaId) + '\',\'' + _escape(mj.id) + '\')" class="text-xs bg-slate-200 px-2 py-1 rounded">✏️</button>'
            +   '<button type="button" onclick="eliminarMejora(\'' + _escape(maquinaId) + '\',\'' + _escape(mj.id) + '\')" class="text-xs bg-red-100 text-red-600 px-2 py-1 rounded">🗑️</button>'
            + '</div>';
    }

    // ==================== TOGGLE TARJETA ====================
    function toggleMaquinaCard(id) {
        var card = document.querySelector('.maquina-card[data-maquina-id="' + id + '"]');
        if (card) card.classList.toggle('expanded');
    }

    // ==================== MODAL MÁQUINA (crear/editar) ====================
    function openMaquinaModal(id) {
        var m = id ? _getMaquina(id) : null;
        _showModal(''
            + '<form onsubmit="saveMaquina(event, \'' + (id || '') + '\')" class="p-5">'
            +   '<h3 class="text-lg font-bold mb-4">' + (id ? '✏️ Editar' : '➕ Nueva') + ' Máquina</h3>'
            +   '<div class="space-y-3">'
            +     '<input type="text" name="name" required placeholder="Nombre" value="' + _escape(m && m.name || '') + '" class="w-full border rounded p-2 text-sm">'
            +     '<input type="text" name="status" placeholder="Estado" value="' + _escape(m && m.status || 'Libre') + '" class="w-full border rounded p-2 text-sm">'
            +   '</div>'
            +   '<div class="mt-5 flex justify-end gap-2">'
            +     '<button type="button" onclick="closeModal()" class="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded">Cancelar</button>'
            +     '<button type="submit" class="px-4 py-2 text-sm bg-maquinas text-white rounded">Guardar</button>'
            +   '</div>'
            + '</form>'
        );
    }

    function saveMaquina(e, id) {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        var form = e && e.target ? e.target : null;
        if (!form) return;
        var data = Object.fromEntries(new FormData(form).entries());
        if (!data.name || !data.name.trim()) {
            _toast('⚠️ El nombre es obligatorio', 'warning');
            return;
        }
        var st = _getState();
        if (id) {
            var m = _getMaquina(id);
            if (m) { m.name = data.name.trim(); m.status = (data.status || 'Libre').trim(); }
        } else {
            st.maquinasConfig.push(_normalizarMaquina({
                id: _generarId('maq'),
                name: data.name.trim(),
                status: (data.status || 'Libre').trim()
            }));
        }
        _persistir();
        renderMaquinas();
        _closeModal();
        _toast('✅ Máquina guardada', 'success');
    }

    function eliminarMaquina(id) {
        if (!id) return;
        if (!confirm('¿Eliminar máquina?')) return;
        var st = _getState();
        st.maquinasConfig = (st.maquinasConfig || []).filter(function (x) {
            return String(x.id) !== String(id);
        });
        // Compatibilidad con `appState.maquinas` legacy
        if (Array.isArray(st.maquinas)) {
            st.maquinas = st.maquinas.filter(function (x) {
                return String(x.id) !== String(id);
            });
        }
        _persistir();
        renderMaquinas();
    }

    // ==================== COMPONENTES ====================
    function openComponenteModal(maquinaId, compId) {
        var m = _getMaquina(maquinaId);
        if (!m) return;
        var c = compId ? m.componentes.find(function (x) { return String(x.id) === String(compId); }) : null;

        _showModal(''
            + '<form onsubmit="saveComponente(event, \'' + _escape(maquinaId) + '\', \'' + (compId || '') + '\')" class="p-5 max-h-[90vh] overflow-y-auto">'
            +   '<h3 class="text-lg font-bold mb-4">' + (compId ? '✏️ Editar' : '➕ Nuevo') + ' Componente</h3>'
            +   '<div class="space-y-3">'
            +     '<input type="text" name="tipo" placeholder="Tipo (ej: Husillo)" value="' + _escape(c && c.tipo || '') + '" class="w-full border rounded p-2 text-sm">'
            +     '<input type="text" name="nombre" required placeholder="Nombre (ej: 2.2 kW refrigerado)" value="' + _escape(c && c.nombre || '') + '" class="w-full border rounded p-2 text-sm">'
            +     '<div class="grid grid-cols-2 gap-2">'
            +       '<input type="number" step="any" name="potencia" placeholder="Potencia (kW/W)" value="' + (c && c.potencia || '') + '" class="w-full border rounded p-2 text-sm">'
            +       '<input type="text" name="unidad" placeholder="Unidad (kW, W, ...)" value="' + _escape(c && c.unidad || '') + '" class="w-full border rounded p-2 text-sm">'
            +     '</div>'
            +     '<textarea name="detalle" placeholder="Detalle/notas" class="w-full border rounded p-2 text-sm">' + _escape(c && c.detalle || '') + '</textarea>'
            +   '</div>'
            +   '<div class="mt-5 flex justify-end gap-2">'
            +     '<button type="button" onclick="closeModal()" class="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded">Cancelar</button>'
            +     '<button type="submit" class="px-4 py-2 text-sm bg-primary text-white rounded">Guardar</button>'
            +   '</div>'
            + '</form>'
        );
    }

    function saveComponente(e, maquinaId, compId) {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        var m = _getMaquina(maquinaId);
        if (!m) return;
        var form = e && e.target ? e.target : null;
        if (!form) return;
        var data = Object.fromEntries(new FormData(form).entries());
        if (!data.nombre || !data.nombre.trim()) {
            _toast('⚠️ El nombre del componente es obligatorio', 'warning');
            return;
        }
        var payload = {
            tipo: (data.tipo || '').trim(),
            nombre: data.nombre.trim(),
            potencia: parseFloat(data.potencia) || 0,
            unidad: (data.unidad || '').trim(),
            detalle: (data.detalle || '').trim()
        };
        if (compId) {
            var c = m.componentes.find(function (x) { return String(x.id) === String(compId); });
            if (c) Object.assign(c, payload);
        } else {
            m.componentes.push(Object.assign({ id: _generarId('comp') }, payload));
        }
        _persistir();
        renderMaquinas();
        _closeModal();
        _toast('✅ Componente guardado', 'success');
    }

    function eliminarComponente(maquinaId, compId) {
        if (!confirm('¿Eliminar componente?')) return;
        var m = _getMaquina(maquinaId);
        if (!m) return;
        m.componentes = m.componentes.filter(function (c) {
            return String(c.id) !== String(compId);
        });
        _persistir();
        renderMaquinas();
    }

    // ==================== CONFIGURACIÓN DE PASOS ====================
    function openPasoModal(maquinaId, pasoId) {
        var m = _getMaquina(maquinaId);
        if (!m) return;
        var p = pasoId ? m.configuracionPasos.find(function (x) { return String(x.id) === String(pasoId); }) : null;

        _showModal(''
            + '<form onsubmit="savePaso(event, \'' + _escape(maquinaId) + '\', \'' + (pasoId || '') + '\')" class="p-5">'
            +   '<h3 class="text-lg font-bold mb-4">' + (pasoId ? '✏️ Editar' : '➕ Nueva') + ' Configuración de Pasos</h3>'
            +   '<div class="space-y-3">'
            +     '<input type="text" name="eje" required placeholder="Eje (X / Y / Z / A / 4to)" value="' + _escape(p && p.eje || '') + '" class="w-full border rounded p-2 text-sm">'
            +     '<input type="number" step="any" name="pasos" placeholder="Pasos por unidad" value="' + (p && p.pasos || 0) + '" class="w-full border rounded p-2 text-sm">'
            +     '<input type="text" name="unidad" placeholder="Unidad (pasos/mm, pasos/grado)" value="' + _escape(p && p.unidad || 'pasos/mm') + '" class="w-full border rounded p-2 text-sm">'
            +     '<input type="text" name="nota" placeholder="Nota de calibración" value="' + _escape(p && p.nota || '') + '" class="w-full border rounded p-2 text-sm">'
            +   '</div>'
            +   '<div class="mt-5 flex justify-end gap-2">'
            +     '<button type="button" onclick="closeModal()" class="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded">Cancelar</button>'
            +     '<button type="submit" class="px-4 py-2 text-sm bg-primary text-white rounded">Guardar</button>'
            +   '</div>'
            + '</form>'
        );
    }

    function savePaso(e, maquinaId, pasoId) {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        var m = _getMaquina(maquinaId);
        if (!m) return;
        var form = e && e.target ? e.target : null;
        if (!form) return;
        var data = Object.fromEntries(new FormData(form).entries());
        if (!data.eje || !data.eje.trim()) {
            _toast('⚠️ El eje es obligatorio', 'warning');
            return;
        }
        var payload = {
            eje: data.eje.trim(),
            pasos: parseFloat(data.pasos) || 0,
            unidad: (data.unidad || 'pasos/mm').trim(),
            nota: (data.nota || '').trim()
        };
        if (pasoId) {
            var p = m.configuracionPasos.find(function (x) { return String(x.id) === String(pasoId); });
            if (p) Object.assign(p, payload);
        } else {
            m.configuracionPasos.push(Object.assign({ id: _generarId('paso') }, payload));
        }
        _persistir();
        renderMaquinas();
        _closeModal();
        _toast('✅ Configuración de pasos guardada', 'success');
    }

    function eliminarPaso(maquinaId, pasoId) {
        if (!confirm('¿Eliminar configuración de pasos?')) return;
        var m = _getMaquina(maquinaId);
        if (!m) return;
        m.configuracionPasos = m.configuracionPasos.filter(function (p) {
            return String(p.id) !== String(pasoId);
        });
        _persistir();
        renderMaquinas();
    }

    // ==================== MEJORAS ====================
    function openMejoraModal(maquinaId, mejoraId) {
        var m = _getMaquina(maquinaId);
        if (!m) return;
        var mj = mejoraId ? m.mejoras.find(function (x) { return String(x.id) === String(mejoraId); }) : null;

        var hoy = new Date().toISOString().slice(0, 10);

        _showModal(''
            + '<form onsubmit="saveMejora(event, \'' + _escape(maquinaId) + '\', \'' + (mejoraId || '') + '\')" class="p-5 max-h-[90vh] overflow-y-auto">'
            +   '<h3 class="text-lg font-bold mb-4">' + (mejoraId ? '✏️ Editar' : '➕ Nueva') + ' Mejora</h3>'
            +   '<div class="space-y-3">'
            +     '<input type="text" name="titulo" required placeholder="Título (ej: Cambio de husillo)" value="' + _escape(mj && mj.titulo || '') + '" class="w-full border rounded p-2 text-sm">'
            +     '<input type="date" name="fecha" value="' + _escape(mj && mj.fecha || hoy) + '" class="w-full border rounded p-2 text-sm">'
            +     '<textarea name="descripcion" placeholder="Descripción de la mejora" class="w-full border rounded p-2 text-sm">' + _escape(mj && mj.descripcion || '') + '</textarea>'
            +     '<textarea name="notas" placeholder="Notas técnicas" class="w-full border rounded p-2 text-sm">' + _escape(mj && mj.notas || '') + '</textarea>'
            +   '</div>'
            +   '<div class="mt-5 flex justify-end gap-2">'
            +     '<button type="button" onclick="closeModal()" class="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded">Cancelar</button>'
            +     '<button type="submit" class="px-4 py-2 text-sm bg-primary text-white rounded">Guardar</button>'
            +   '</div>'
            + '</form>'
        );
    }

    function saveMejora(e, maquinaId, mejoraId) {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        var m = _getMaquina(maquinaId);
        if (!m) return;
        var form = e && e.target ? e.target : null;
        if (!form) return;
        var data = Object.fromEntries(new FormData(form).entries());
        if (!data.titulo || !data.titulo.trim()) {
            _toast('⚠️ El título es obligatorio', 'warning');
            return;
        }
        var payload = {
            titulo: data.titulo.trim(),
            fecha: (data.fecha || new Date().toISOString().slice(0, 10)).trim(),
            descripcion: (data.descripcion || '').trim(),
            notas: (data.notas || '').trim()
        };
        if (mejoraId) {
            var mj = m.mejoras.find(function (x) { return String(x.id) === String(mejoraId); });
            if (mj) Object.assign(mj, payload);
        } else {
            m.mejoras.push(Object.assign({ id: _generarId('mej') }, payload));
        }
        _persistir();
        renderMaquinas();
        _closeModal();
        _toast('✅ Mejora guardada', 'success');
    }

    function eliminarMejora(maquinaId, mejoraId) {
        if (!confirm('¿Eliminar mejora?')) return;
        var m = _getMaquina(maquinaId);
        if (!m) return;
        m.mejoras = m.mejoras.filter(function (mj) {
            return String(mj.id) !== String(mejoraId);
        });
        _persistir();
        renderMaquinas();
    }

    // ==================== BITÁCORA (se preserva) ====================
    function openBitacoraModal(maquinaId) {
        var m = _getMaquina(maquinaId);
        if (!m) return;
        var hoy = new Date().toISOString().slice(0, 10);
        _showModal(''
            + '<form onsubmit="saveBitacoraEntry(event, \'' + _escape(maquinaId) + '\')" class="p-5">'
            +   '<h3 class="text-lg font-bold mb-4">📓 Nueva entrada de Bitácora</h3>'
            +   '<div class="space-y-3">'
            +     '<input type="date" name="fecha" value="' + hoy + '" class="w-full border rounded p-2 text-sm">'
            +     '<textarea name="texto" required placeholder="Texto de la bitácora" class="w-full border rounded p-2 text-sm"></textarea>'
            +   '</div>'
            +   '<div class="mt-5 flex justify-end gap-2">'
            +     '<button type="button" onclick="closeModal()" class="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded">Cancelar</button>'
            +     '<button type="submit" class="px-4 py-2 text-sm bg-maquinas text-white rounded">Guardar</button>'
            +   '</div>'
            + '</form>'
        );
    }

    function saveBitacoraEntry(e, maquinaId) {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        var m = _getMaquina(maquinaId);
        if (!m) return;
        var form = e && e.target ? e.target : null;
        if (!form) return;
        var data = Object.fromEntries(new FormData(form).entries());
        if (!data.texto || !data.texto.trim()) {
            _toast('⚠️ El texto es obligatorio', 'warning');
            return;
        }
        m.bitacora.push({
            id: _generarId('bit'),
            fecha: (data.fecha || new Date().toISOString().slice(0, 10)),
            texto: data.texto.trim()
        });
        _persistir();
        renderMaquinas();
        _closeModal();
        _toast('✅ Entrada guardada', 'success');
    }

    function eliminarBitacoraEntry(maquinaId, entryId) {
        if (!confirm('¿Eliminar entrada de bitácora?')) return;
        var m = _getMaquina(maquinaId);
        if (!m) return;
        m.bitacora = m.bitacora.filter(function (b) {
            return String(b.id) !== String(entryId);
        });
        _persistir();
        renderMaquinas();
    }

    // ==================== EXPOSICIÓN GLOBAL ====================
    // Solo definimos si no existe ya (permite cargar en cualquier orden).
    var exports = {
        renderMaquinas: renderMaquinas,
        openMaquinaModal: openMaquinaModal,
        saveMaquina: saveMaquina,
        eliminarMaquina: eliminarMaquina,
        toggleMaquinaCard: toggleMaquinaCard,
        // Componentes
        openComponenteModal: openComponenteModal,
        saveComponente: saveComponente,
        eliminarComponente: eliminarComponente,
        // Configuración de Pasos
        openPasoModal: openPasoModal,
        savePaso: savePaso,
        eliminarPaso: eliminarPaso,
        // Mejoras
        openMejoraModal: openMejoraModal,
        saveMejora: saveMejora,
        eliminarMejora: eliminarMejora,
        // Bitácora
        openBitacoraModal: openBitacoraModal,
        saveBitacoraEntry: saveBitacoraEntry,
        eliminarBitacoraEntry: eliminarBitacoraEntry
    };
    Object.keys(exports).forEach(function (k) {
        if (typeof window[k] !== 'function') {
            window[k] = exports[k];
        } else {
            console.log('[maquinas] window.' + k + ' ya existía; se respeta.');
        }
    });

    // ==================== INICIALIZACIÓN DEFENSIVA ====================
    function _bootstrap() {
        try {
            _normalizarTodas();
            var tabMaq = document.getElementById('tab-maquinas');
            var isVisible = tabMaq && !tabMaq.classList.contains('hidden');
            if (isVisible) renderMaquinas();
        } catch (e) {
            console.warn('[maquinas] bootstrap warn:', e);
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', _bootstrap);
    } else {
        _bootstrap();
    }

    console.log('[maquinas.js] Módulo Máquinas cargado correctamente.');
})();