/* ============================================================
   MÓDULO RIFAS - SISTEMA DE GESTIÓN INTEGRAL (SGI)
   Archivo: gestion-integral/js/rifas.js
   v1.8 - Módulo de gestión de rifas
          + NUEVOS CAMPOS POR RIFA (compatibles con rifas antiguas):
            titulo, etiqueta, modoSorteo, descripcionDetallada,
            especificaciones, miniaturaDataUrl, galeriaDataUrls
          + Compresión de imágenes en navegador (FileReader + Canvas):
            * miniatura: 480x480 / calidad 0.72
            * galería:   1024x1024 / calidad 0.75
            * validación de peso total ~1.8 MB con _toast
          + Modal Crear Rifa con campos extendidos e imágenes
          + Modal Editar Rifa (openEditarRifaModal / guardarEdicionRifa)
            - NO altera id, desdeNum, hastaNum, padLength, createdAt
              ni el arreglo numeros (reservas/pagos/comisiones intactos)
          + Cuadro/Captura mejorado:
            * Toggle Mostrar/Ocultar miniatura (cambiarMiniaturaCuadroRifa)
            * titulo, modoSorteo, Precio visibles
            * grid 10 columnas con CERO datos personales
          + _construirEstadoPublicoRifas envía campos públicos extendidos
            (titulo, etiqueta, modoSorteo, descripcionDetallada,
             especificaciones, costoNumero, miniaturaDataUrl,
             galeriaDataUrls) SIN datos personales ni contables privados
          + _sincronizarRifasPublicasSupabase mantiene solo console.warn
            de errores (sin logs de depuración)
          + se conserva: Cobrar por número (deshabilitado si pagado),
            mensajes con URL + "Sistema de Gestión Integral.",
            números encogidos, semáforo verde/rojo, contadores, neto,
            creación sin organizador, edición de campos, modal Cobrar.

   Responsabilidades:
   - Render de la vista de Rifas (#rifasContainer)
   - Crear rifa con rango de números (desde/hasta) y formato (00..99, 1..500)
   - Editar metadatos de la rifa sin tocar reservas ni contabilidad
   - Panel por rifa con contadores (total, vendidos, pendientes, resumen contable)
   - Listado editable de números por rifa (comprador, teléfono, vendedor,
     organizador, estado de pago, estado de comisión)
   - Cálculo de comisión restada del valor del número para el neto contable
   - Cuadro visual para captura/publicación (sin datos personales)
   - Sincronización pública anónima hacia sgi_estado_modulos ('rifas_publico')
   - Control de permisos: solo administrador o usuario con permiso explícito
     puede crear/editar rifas / enviar mensajes / cobrar (botones condicionales).
   - Eliminar rifa completa (con confirmación).

   REGLAS DE COEXISTENCIA CON sgi.js:
   - NO redeclara appState, showToast, showModal, closeModal,
     saveToLocalStorage, escapeHtml, formatNumber, generarId.
   - Usa helpers defensivos (_toast, _escape, _formatNumber, _generarId,
     _persistir, _showModal, _closeModal, _getState).
   - Expone en window: renderRifas, openCrearRifaModal, guardarRifa,
     openEditarRifaModal, guardarEdicionRifa,
     editarNumeroRifa, guardarNumeroRifa, actualizarEstadoNumeroRifa,
     eliminarRifa, notificarCompraRifa, notificarPagadoRifa,
     abrirCobrarRifa, confirmarCobrarRifa, toggleNumerosRifa,
     toggleNumeroIndividualRifa, cobrarNumeroRifa, abrirCuadroRifa,
     cambiarEstiloCuadroRifa, cambiarMiniaturaCuadroRifa.
   ============================================================ */

(function () {
    'use strict';

    // ==================== CONSTANTES ====================
    var URL_SOL = 'https://www.solaccesoriosoficial.com';
    var CIERRE_SISTEMA = 'Sistema de Gestión Integral.';
    var CLAVE_RIFAS_PUBLICO = 'rifas_publico';

    // Límites de compresión / peso para Supabase
    var MINI_MAX_LADO = 480;
    var MINI_CALIDAD = 0.72;
    var GAL_MAX_LADO = 1024;
    var GAL_CALIDAD = 0.75;
    var PESO_TOTAL_MAX_BYTES = 1.8 * 1024 * 1024; // ~1.8 MB

    // Estado global de UI para el cuadro visual (solo en memoria)
    var _estiloCuadroRifa = 'blanco'; // 'blanco' | 'x'
    var _mostrarMiniaturaCuadro = true; // toggle de miniatura en captura

    // Buffers temporales para el modal de crear/editar rifa
    // (evitan subir imágenes al appState antes de guardar)
    var _bufferMiniatura = null;
    var _bufferGaleria = [];

    // ==================== HELPERS DEFENSIVOS ====================

    function _toast(msg, tipo) {
        if (typeof window.showToast === 'function') return window.showToast(msg, tipo);
        console.log('[rifas/toast]', tipo || 'info', msg);
    }

    function _escape(str) {
        if (typeof window.escapeHtml === 'function') return window.escapeHtml(str);
        if (str === null || str === undefined) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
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
            if (!Array.isArray(window.appState.rifas)) window.appState.rifas = [];
            return window.appState;
        }
        console.warn('[rifas] appState no disponible; usando objeto temporal.');
        if (!window.appState) window.appState = {};
        if (!Array.isArray(window.appState.rifas)) window.appState.rifas = [];
        return window.appState;
    }

    /**
     * Devuelve una URL segura para `img.src`.
     * Solo permite data:image/*, http:// y https:// (evita XSS por javascript:).
     */
    function _safeImgSrc(src) {
        if (typeof src !== 'string') return '';
        var s = src.trim();
        if (!s) return '';
        if (/^data:image\//i.test(s)) return s;
        if (/^https?:\/\//i.test(s)) return s;
        return '';
    }

    // ==================== COMPRESIÓN DE IMÁGENES EN NAVEGADOR ====================
    /**
     * Comprime un archivo de imagen usando FileReader + Canvas y devuelve
     * un DataURL JPEG. Devuelve Promise<string>.
     */
    function _comprimirImagenArchivo(file, maxAncho, maxAlto, calidad) {
        return new Promise(function (resolve, reject) {
            try {
                if (!file || !/^image\//i.test(file.type || '')) {
                    reject(new Error('Archivo no es una imagen válida.'));
                    return;
                }
                var reader = new FileReader();
                reader.onerror = function () {
                    reject(new Error('No se pudo leer el archivo de imagen.'));
                };
                reader.onload = function () {
                    try {
                        var img = new Image();
                        img.onerror = function () {
                            reject(new Error('No se pudo decodificar la imagen.'));
                        };
                        img.onload = function () {
                            try {
                                var w = img.naturalWidth || img.width;
                                var h = img.naturalHeight || img.height;
                                if (!w || !h) {
                                    reject(new Error('Imagen sin dimensiones.'));
                                    return;
                                }
                                var ratio = Math.min(maxAncho / w, maxAlto / h, 1);
                                var nw = Math.max(1, Math.round(w * ratio));
                                var nh = Math.max(1, Math.round(h * ratio));

                                var canvas = document.createElement('canvas');
                                canvas.width = nw;
                                canvas.height = nh;
                                var ctx = canvas.getContext('2d');
                                if (!ctx) {
                                    reject(new Error('Canvas 2D no disponible.'));
                                    return;
                                }
                                ctx.fillStyle = '#ffffff';
                                ctx.fillRect(0, 0, nw, nh);
                                ctx.drawImage(img, 0, 0, nw, nh);
                                var dataUrl = canvas.toDataURL('image/jpeg', calidad);
                                resolve(dataUrl);
                            } catch (e) {
                                reject(e);
                            }
                        };
                        img.src = String(reader.result || '');
                    } catch (e) {
                        reject(e);
                    }
                };
                reader.readAsDataURL(file);
            } catch (e) {
                reject(e);
            }
        });
    }

    /**
     * Estima los bytes crudos de un DataURL base64 (aproximado).
     */
    function _estimarBytesDataUrl(dataUrl) {
        if (typeof dataUrl !== 'string' || !dataUrl) return 0;
        var idx = dataUrl.indexOf(',');
        var b64 = idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl;
        return Math.ceil((b64.length * 3) / 4);
    }

    /**
     * Calcula el peso total aproximado de miniatura + galería.
     */
    function _pesoTotalRifa(titulo, miniaturaDataUrl, galeriaDataUrls) {
        var total = _estimarBytesDataUrl(miniaturaDataUrl);
        if (Array.isArray(galeriaDataUrls)) {
            galeriaDataUrls.forEach(function (u) { total += _estimarBytesDataUrl(u); });
        }
        return total;
    }

    /**
     * Valida peso y avisa al usuario si supera el límite configurado.
     * Devuelve true si se puede continuar.
     */
    function _validarPesoImagenes(etiquetaRifa, miniaturaDataUrl, galeriaDataUrls) {
        var bytes = _pesoTotalRifa(etiquetaRifa, miniaturaDataUrl, galeriaDataUrls);
        if (bytes > PESO_TOTAL_MAX_BYTES) {
            _toast('⚠️ Las imágenes superan ~1.8 MB; reduce cantidad o calidad antes de guardar', 'warning');
            return false;
        }
        return true;
    }

    // ==================== PUBLICACIÓN PÚBLICA ANÓNIMA (SUPABASE) ====================
    /**
     * Construye un payload 100% anónimo a partir de appState.rifas.
     * PROHIBIDO incluir compradorNombre, compradorTelefono, vendedorNombre,
     * organizadorNombre, comision, bruto, neto o montos recaudados.
     */
    function _construirEstadoPublicoRifas(rifas) {
        var lista = Array.isArray(rifas) ? rifas : [];
        return lista.map(function (r) {
            if (!r || typeof r !== 'object') return null;

            var desdeNum = Number.isFinite(Number(r.desdeNum)) ? parseInt(r.desdeNum, 10) : 0;
            var hastaNum = Number.isFinite(Number(r.hastaNum)) ? parseInt(r.hastaNum, 10) : 99;
            var padLength = (Number.isFinite(Number(r.padLength)) && Number(r.padLength) > 0)
                ? parseInt(r.padLength, 10)
                : _detectarPadLength(r.desdeRaw, r.hastaRaw);

            var reservados = {};
            var nums = Array.isArray(r.numeros) ? r.numeros : [];
            nums.forEach(function (n, idx) {
                if (!n || typeof n !== 'object') return;
                if (!_numeroReservado(n)) return;

                var valorNum = Number.isFinite(Number(n.numeroValor))
                    ? parseInt(n.numeroValor, 10)
                    : (desdeNum + idx);
                var etiqueta = (n.numeroEtiqueta !== undefined && n.numeroEtiqueta !== null && String(n.numeroEtiqueta).trim() !== '')
                    ? String(n.numeroEtiqueta).trim()
                    : _formatearNumero(valorNum, padLength);

                reservados[etiqueta] = true;
                if (isFinite(valorNum)) {
                    reservados[String(valorNum)] = true;
                    if (padLength > 0) {
                        reservados[_formatearNumero(valorNum, padLength)] = true;
                    }
                }
            });

            // Galería: solo URLs seguras
            var galeria = Array.isArray(r.galeriaDataUrls) ? r.galeriaDataUrls : [];
            var galeriaSegura = galeria.map(_safeImgSrc).filter(function (u) { return u !== ''; });

            var miniSegura = _safeImgSrc(r.miniaturaDataUrl);

            return {
                id: r.id !== undefined && r.id !== null ? String(r.id) : '',
                titulo: typeof r.titulo === 'string' ? r.titulo : '',
                etiqueta: typeof r.etiqueta === 'string' ? r.etiqueta : '',
                descripcion: typeof r.descripcion === 'string' ? r.descripcion : '',
                modoSorteo: typeof r.modoSorteo === 'string' ? r.modoSorteo : '',
                descripcionDetallada: typeof r.descripcionDetallada === 'string' ? r.descripcionDetallada : '',
                especificaciones: typeof r.especificaciones === 'string' ? r.especificaciones : '',
                costoNumero: Number.isFinite(Number(r.costoNumero)) ? Number(r.costoNumero) : 0,
                desdeNum: desdeNum,
                hastaNum: hastaNum,
                padLength: padLength,
                activa: r.activa !== false,
                miniaturaDataUrl: miniSegura,
                galeriaDataUrls: galeriaSegura,
                reservados: reservados
            };
        }).filter(function (item) {
            return item !== null;
        });
    }

    /**
     * Sincroniza de forma asíncrona y no bloqueante el estado público
     * anónimo de las rifas hacia public.sgi_estado_modulos ('rifas_publico').
     */
    function _sincronizarRifasPublicasSupabase() {
        try {
            var sgiSupa = window.SGISupabase;
            if (!sgiSupa || typeof sgiSupa.saveEstadoModulo !== 'function') {
                console.warn('[rifas] SGISupabase no disponible; se omite sincronización de rifas_publico.');
                return;
            }

            var listo = Boolean(sgiSupa.isReady);
            if (!listo && typeof sgiSupa.refresh === 'function') {
                listo = Boolean(sgiSupa.refresh());
            }
            if (!listo) {
                console.warn('[rifas] SGISupabase no está listo; se omite sincronización de rifas_publico.');
                return;
            }

            var state = _getState();
            var payloadPublico = {
                rifas: _construirEstadoPublicoRifas(state.rifas),
                updatedAt: Date.now()
            };

            Promise.resolve()
                .then(function () {
                    return sgiSupa.saveEstadoModulo(CLAVE_RIFAS_PUBLICO, payloadPublico);
                })
                .then(function (res) {
                    if (res && res.ok === false) {
                        console.warn('[rifas] No se pudo sincronizar rifas_publico en Supabase:', res && res.error);
                    }
                })
                .catch(function (err) {
                    console.warn('[rifas] Error al sincronizar rifas_publico en Supabase:', err);
                });
        } catch (e) {
            console.warn('[rifas] Excepción en _sincronizarRifasPublicasSupabase:', e);
        }
    }

    function _persistir() {
        var res;
        if (typeof window.saveToLocalStorage === 'function') {
            res = window.saveToLocalStorage();
        } else if (typeof window.guardarEstado === 'function') {
            res = window.guardarEstado();
        }
        _sincronizarRifasPublicasSupabase();
        return res;
    }

    // ==================== HELPERS DE PERMISOS ====================
    function _esAdminOConPermisoRifas() {
        var u = window.usuarioActivo || (window.appState && window.appState.usuarioActivo);
        if (!u || typeof u !== 'object') {
            return true;
        }
        if (typeof window.esUsuarioAdministrador === 'function') {
            if (window.esUsuarioAdministrador(u)) return true;
        } else {
            var rolFb = String(u.rol || u.role || '').trim().toLowerCase();
            if (String(u.id || '') === 'admin_default') return true;
            if (rolFb === 'admin' || rolFb === 'administrador' || rolFb === 'administrator') return true;
        }
        if (u.permisos_rifas === true) return true;
        if (u.puede_crear_rifas === true) return true;
        if (u.puede_gestionar_rifas === true) return true;
        if (u.permisos && typeof u.permisos === 'object') {
            if (u.permisos.permisos_rifas === true) return true;
            if (u.permisos.puede_crear_rifas === true) return true;
            if (u.permisos.puede_gestionar_rifas === true) return true;
        }
        var permitidas = Array.isArray(u.pestanas_permitidas) ? u.pestanas_permitidas : [];
        return permitidas.indexOf('rifas') >= 0 || permitidas.indexOf('crear_rifa') >= 0;
    }

    function _puedeCrearRifas() {
        return _esAdminOConPermisoRifas();
    }

    function _puedeEnviarMensajesRifa() {
        var u = window.usuarioActivo || (window.appState && window.appState.usuarioActivo);
        if (!u || typeof u !== 'object') return true;

        if (typeof window.esUsuarioAdministrador === 'function') {
            if (window.esUsuarioAdministrador(u)) return true;
        } else {
            var rolFb = String(u.rol || u.role || '').trim().toLowerCase();
            if (String(u.id || '') === 'admin_default') return true;
            if (rolFb === 'admin' || rolFb === 'administrador' || rolFb === 'administrator') return true;
        }

        if (u.puede_enviar_mensajes_rifa === true) return true;
        if (u.permisos_mensajes_rifas === true) return true;
        if (u.puede_gestionar_rifas === true) return true;
        if (u.permisos_rifas === true) return true;

        if (u.permisos && typeof u.permisos === 'object') {
            if (u.permisos.puede_enviar_mensajes_rifa === true) return true;
            if (u.permisos.permisos_mensajes_rifas === true) return true;
            if (u.permisos.puede_gestionar_rifas === true) return true;
            if (u.permisos.permisos_rifas === true) return true;
        }

        var permitidas = Array.isArray(u.pestanas_permitidas) ? u.pestanas_permitidas : [];
        return permitidas.indexOf('rifas') >= 0;
    }

    // ==================== HELPERS DE NÚMEROS ====================
    function _detectarPadLength(desdeRaw, hastaRaw) {
        function lenIfPadded(raw) {
            var s = String(raw || '').trim();
            if (/^0+[0-9]+$/.test(s)) return s.length;
            return 0;
        }
        var l1 = lenIfPadded(desdeRaw);
        var l2 = lenIfPadded(hastaRaw);
        return Math.max(l1, l2);
    }

    function _formatearNumero(valor, padLength) {
        var n = parseInt(valor, 10);
        if (!isFinite(n)) return String(valor);
        if (padLength > 0) {
            var s = String(n);
            while (s.length < padLength) s = '0' + s;
            return s;
        }
        return String(n);
    }

    function _resumenRifa(rifa) {
        var nums = Array.isArray(rifa.numeros) ? rifa.numeros : [];
        var total = nums.length;
        var vendidos = 0;
        var pendientes = 0;
        var bruto = 0;
        var comisiones = 0;
        var neto = 0;
        var costo = Number(rifa.costoNumero || 0);
        var comision = Number(rifa.comision || 0);

        nums.forEach(function (n) {
            if (!n) return;
            var tieneComprador = n.compradorNombre && String(n.compradorNombre).trim() !== '';
            var pagado = n.estadoPago === 'pagado';
            if (tieneComprador || pagado) {
                vendidos++;
                if (pagado) {
                    bruto += costo;
                    var netoItem = Math.max(0, costo - comision);
                    comisiones += comision;
                    neto += netoItem;
                }
            } else {
                pendientes++;
            }
        });

        return {
            total: total,
            vendidos: vendidos,
            pendientes: pendientes,
            bruto: Number(bruto.toFixed(2)),
            comisiones: Number(comisiones.toFixed(2)),
            neto: Number(neto.toFixed(2))
        };
    }

    function _numeroReservado(n) {
        if (!n) return false;
        var tieneComprador = n.compradorNombre && String(n.compradorNombre).trim() !== '';
        return tieneComprador || n.estadoPago === 'pagado';
    }

    /**
     * Devuelve el título público de la rifa (titulo o descripcion).
     */
    function _tituloPublicoRifa(rifa) {
        if (!rifa || typeof rifa !== 'object') return '';
        var t = (rifa.titulo && String(rifa.titulo).trim()) || '';
        if (t) return t;
        var d = (rifa.descripcion && String(rifa.descripcion).trim()) || '';
        return d;
    }

    // ==================== MENSAJES DE RIFA ====================
    function _mostrarMensajeModal(opts) {
        var titulo = opts && opts.titulo ? opts.titulo : '📩 Mensaje';
        var mensaje = (opts && opts.mensaje) || '';
        var telefono = (opts && opts.telefono) || '';
        var telefonoLimpio = '';
        if (telefono) {
            if (typeof window.limpiarNumeroWhatsApp === 'function') {
                telefonoLimpio = window.limpiarNumeroWhatsApp(telefono) || '';
            } else {
                telefonoLimpio = String(telefono).replace(/[^0-9]/g, '');
                if (telefonoLimpio.length === 8) telefonoLimpio = '502' + telefonoLimpio;
                if (telefonoLimpio.length === 9 && telefonoLimpio.charAt(0) === '5') {
                    telefonoLimpio = '502' + telefonoLimpio;
                }
            }
        }

        var mensajeEsc = _escape(mensaje);
        var idTextarea = 'rifaMsgText_' + Date.now();

        var botones = ''
            + (telefonoLimpio
                    ? '<button type="button" onclick="_rifaAbrirWhatsApp(\'' + _escape(String(telefonoLimpio)) + '\',\'' + idTextarea + '\')" class="px-3 py-2 text-sm bg-whatsapp text-white rounded">📱 Enviar por WhatsApp</button>'
                    : '<span class="text-xs text-slate-500">Sin teléfono válido para WhatsApp.</span>')
            + '<button type="button" onclick="_rifaCopiarMensaje(\'' + idTextarea + '\')" class="px-3 py-2 text-sm bg-slate-200 text-slate-700 rounded">📋 Copiar mensaje</button>'
            + '<button type="button" onclick="closeModal()" class="px-3 py-2 text-sm bg-primary text-white rounded">Cerrar</button>';

        _showModal(''
            + '<div class="p-5 max-h-[90vh] overflow-y-auto">'
            +   '<h3 class="text-lg font-bold mb-2">' + _escape(titulo) + '</h3>'
            +   '<textarea id="' + idTextarea + '" class="w-full border rounded p-2 text-sm min-h-[180px] font-mono">' + mensajeEsc + '</textarea>'
            +   '<div class="mt-4 flex flex-wrap gap-2 justify-end">' + botones + '</div>'
            + '</div>'
        );
    }

    window._rifaAbrirWhatsApp = function (telefonoLimpio, idTextarea) {
        var ta = document.getElementById(idTextarea);
        var msg = ta ? ta.value : '';
        if (typeof window.enviarWhatsApp === 'function') {
            try { window.enviarWhatsApp(telefonoLimpio, msg); return; } catch (e) {}
        }
        var url = 'https://wa.me/' + telefonoLimpio + '?text=' + encodeURIComponent(msg);
        try { window.open(url, '_blank'); } catch (e) {}
    };

    window._rifaCopiarMensaje = function (idTextarea) {
        var ta = document.getElementById(idTextarea);
        if (!ta) return;
        var msg = ta.value || '';
        var ok = false;
        try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(msg);
                ok = true;
            }
        } catch (e) {}
        if (!ok) {
            try {
                ta.select();
                document.execCommand('copy');
                ok = true;
            } catch (e) {}
        }
        _toast(ok ? '📋 Mensaje copiado' : '⚠️ No se pudo copiar', ok ? 'success' : 'warning');
    };

    function _mensajeCompra(n, rifa) {
        var comprador = (n.compradorNombre || 'amigo(a)').trim() || 'amigo(a)';
        var num = n.numeroEtiqueta || _formatearNumero(n.numeroValor, rifa.padLength);
        var desc = (_tituloPublicoRifa(rifa) || '').trim();
        return '¡Hola ' + comprador + '! Hemos anotado tu número *' + num + '*' +
               ' para la rifa de *' + desc + '*. ' +
               '¡Que la suerte te favorezca y mucho éxito! ' +
               'Tu número ya está reservado para ti. ' +
               'Conoce más en ' + URL_SOL + ' — ' + CIERRE_SISTEMA;
    }

    function _mensajePagado(n, rifa) {
        var comprador = (n.compradorNombre || 'amigo(a)').trim() || 'amigo(a)';
        var num = n.numeroEtiqueta || _formatearNumero(n.numeroValor, rifa.padLength);
        var desc = (_tituloPublicoRifa(rifa) || '').trim();
        return '¡Hola ' + comprador + '! Hemos procesado correctamente el pago de tu número *' + num + '*' +
               ' para la rifa de *' + desc + '*. ' +
               '¡Muchas gracias por participar y mucha suerte! ' +
               'Conoce más en ' + URL_SOL + ' — ' + CIERRE_SISTEMA;
    }

    function _mensajeCobro(n, rifa) {
        var comprador = (n.compradorNombre || 'amigo(a)').trim() || 'amigo(a)';
        var num = n.numeroEtiqueta || _formatearNumero(n.numeroValor, rifa.padLength);
        var desc = (_tituloPublicoRifa(rifa) || '').trim();
        var costo = _formatNumber(rifa.costoNumero || 0);
        return '¡Hola ' + comprador + '! Te recordamos amablemente el cobro de tu número *' + num + '*' +
               ' para la rifa de *' + desc + '* (monto Q ' + costo + '). ' +
               '¡Que la suerte te favorezca y mucho éxito! ' +
               'Conoce más en ' + URL_SOL + ' — ' + CIERRE_SISTEMA;
    }

    function notificarCompraRifa(rifaId, numeroIdx) {
        if (!_puedeEnviarMensajesRifa()) {
            _toast('⛔ No tienes permiso para enviar mensajes de rifa', 'warning');
            return;
        }
        var state = _getState();
        var rifa = (state.rifas || []).find(function (r) { return String(r.id) === String(rifaId); });
        if (!rifa) { _toast('⚠️ Rifa no encontrada', 'warning'); return; }
        var n = (rifa.numeros || [])[numeroIdx];
        if (!n) { _toast('⚠️ Número no encontrado', 'warning'); return; }

        var mensaje = _mensajeCompra(n, rifa);
        _mostrarMensajeModal({
            titulo: '🎉 Notificar reserva / compra',
            mensaje: mensaje,
            telefono: n.compradorTelefono || ''
        });
    }

    function _mensajePagadoModal(rifa, n) {
        if (!_puedeEnviarMensajesRifa()) {
            _toast('✅ Pago marcado como pagado', 'success');
            return;
        }
        var mensaje = _mensajePagado(n, rifa);
        _mostrarMensajeModal({
            titulo: '💵 Pago procesado',
            mensaje: mensaje,
            telefono: n.compradorTelefono || ''
        });
    }

    function cobrarNumeroRifa(rifaId, numeroIdx) {
        if (!_puedeEnviarMensajesRifa()) {
            _toast('⛔ No tienes permiso para cobrar números de rifa', 'warning');
            return;
        }
        var state = _getState();
        var rifa = (state.rifas || []).find(function (r) { return String(r.id) === String(rifaId); });
        if (!rifa) { _toast('⚠️ Rifa no encontrada', 'warning'); return; }
        var n = (rifa.numeros || [])[numeroIdx];
        if (!n) { _toast('⚠️ Número no encontrado', 'warning'); return; }

        if (n.estadoPago === 'pagado') {
            _toast('✅ Este número ya está pagado', 'info');
            return;
        }

        var mensaje = _mensajeCobro(n, rifa);
        _mostrarMensajeModal({
            titulo: '💰 Cobrar número ' + (n.numeroEtiqueta || _formatearNumero(n.numeroValor, rifa.padLength)),
            mensaje: mensaje,
            telefono: n.compradorTelefono || ''
        });
    }

    // ==================== CUADRO VISUAL / CAPTURA ====================
    /**
     * Cambia el estilo global del cuadro visual entre:
     *   'blanco' -> vendidos con fondo blanco sólido (sin número visible)
     *   'x'      -> vendidos con una X sutil
     * Re-renderiza el modal de cuadro si está abierto.
     */
    function cambiarEstiloCuadroRifa(estilo) {
        if (estilo !== 'blanco' && estilo !== 'x') return;
        _estiloCuadroRifa = estilo;
        var modalAbierto = document.getElementById('modalContainer');
        if (modalAbierto && !modalAbierto.classList.contains('hidden')) {
            var form = document.querySelector('#modalContent form[data-cuadro-rifa]');
            if (form) {
                var rifaId = form.getAttribute('data-cuadro-rifa');
                abrirCuadroRifa(rifaId);
            }
        }
    }

    /**
     * Activa/desactiva la miniatura en el cuadro de captura y re-renderiza
     * el modal si está abierto. Pensado para: captura WhatsApp (con miniatura)
     * vs captura para Facebook/Instagram (sin miniatura).
     */
    function cambiarMiniaturaCuadroRifa(valor) {
        if (typeof valor === 'boolean') {
            _mostrarMiniaturaCuadro = valor;
        } else {
            _mostrarMiniaturaCuadro = !_mostrarMiniaturaCuadro;
        }
        var modalAbierto = document.getElementById('modalContainer');
        if (modalAbierto && !modalAbierto.classList.contains('hidden')) {
            var form = document.querySelector('#modalContent form[data-cuadro-rifa]');
            if (form) {
                var rifaId = form.getAttribute('data-cuadro-rifa');
                abrirCuadroRifa(rifaId);
            }
        }
    }

    /**
     * Construye la celda del cuadro visual para un número.
     * Sin datos personales: solo número (si disponible) u ocultamiento (si vendido).
     */
    function _celdaCuadroHtml(n, rifa) {
        var etiqueta = n.numeroEtiqueta || _formatearNumero(n.numeroValor, rifa.padLength);
        var reservado = _numeroReservado(n);

        if (!reservado) {
            // Disponible: número visible, listo para tomar captura
            return ''
                + '<div class="aspect-square flex items-center justify-center rounded border border-slate-300 bg-white text-slate-900 font-mono font-bold text-sm">'
                +   _escape(etiqueta)
                + '</div>';
        }

        // Vendido: ocultar número
        if (_estiloCuadroRifa === 'x') {
            return ''
                + '<div class="aspect-square flex items-center justify-center rounded border border-slate-300 bg-white text-slate-400 font-bold text-lg select-none">'
                +   '✕'
                + '</div>';
        }

        // Estilo por defecto: fondo blanco sólido
        return ''
            + '<div class="aspect-square flex items-center justify-center rounded border border-slate-300 bg-white text-white font-mono font-bold text-sm select-none">'
            +   _escape(etiqueta)
            + '</div>';
    }

    /**
     * Abre el modal con el cuadro/talonario visual de la rifa, listo para
     * tomar captura. NO muestra datos personales.
     */
    function abrirCuadroRifa(rifaId) {
        var state = _getState();
        var rifa = (state.rifas || []).find(function (r) { return String(r.id) === String(rifaId); });
        if (!rifa) { _toast('⚠️ Rifa no encontrada', 'warning'); return; }

        var nums = Array.isArray(rifa.numeros) ? rifa.numeros : [];
        if (!nums.length) {
            _toast('⚠️ La rifa no tiene números', 'warning');
            return;
        }

        var titulo = _tituloPublicoRifa(rifa) || 'Rifa';
        var miniSrc = _safeImgSrc(rifa.miniaturaDataUrl);

        // Construir filas de 10 columnas respetando el rango
        var celdas = '';
        nums.forEach(function (n) {
            celdas += _celdaCuadroHtml(n, rifa);
        });

        var estiloActivoBlanco = _estiloCuadroRifa === 'blanco';
        var estiloActivoX = _estiloCuadroRifa === 'x';
        var miniActiva = _mostrarMiniaturaCuadro && miniSrc !== '';

        var bloqueMini = '';
        if (_mostrarMiniaturaCuadro) {
            if (miniSrc) {
                bloqueMini = '<img src="' + _escape(miniSrc) + '" alt="Miniatura" class="max-h-36 object-contain mx-auto rounded border border-slate-300 mb-3" />';
            } else {
                bloqueMini = '<p class="text-[11px] text-slate-400 text-center mb-3">Sin miniatura configurada</p>';
            }
        }

        var bloqueModoSorteo = '';
        if (rifa.modoSorteo && String(rifa.modoSorteo).trim() !== '') {
            bloqueModoSorteo = '<p class="text-center text-[12px] text-slate-600 mb-1">' + _escape(rifa.modoSorteo) + '</p>';
        }

        var precio = 'Precio: Q ' + _formatNumber(rifa.costoNumero || 0);

        var botonMini = ''
            + '<button type="button" onclick="cambiarMiniaturaCuadroRifa()" '
            +   'class="px-2 py-1 rounded border ' + (miniActiva ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-700 border-slate-300') + '">'
            +   (_mostrarMiniaturaCuadro ? 'Ocultar miniatura' : 'Mostrar miniatura')
            + '</button>';

        _showModal(''
            + '<form data-cuadro-rifa="' + _escape(rifaId) + '" onsubmit="event.preventDefault();" class="p-4 sm:p-5 max-h-[92vh] overflow-y-auto">'
            +   '<div class="flex justify-between items-start gap-2 mb-3">'
            +     '<h3 class="text-lg sm:text-xl font-bold text-slate-900 leading-tight">' + _escape(titulo) + '</h3>'
            +     '<button type="button" onclick="closeModal()" class="text-slate-400 hover:text-slate-700 text-xl leading-none" title="Cerrar">✕</button>'
            +   '</div>'

            // Encabezado público del cuadro
            +   bloqueMini
            +   '<p class="text-center text-[13px] font-semibold text-slate-800 mb-1">' + _escape(titulo) + '</p>'
            +   bloqueModoSorteo
            +   '<p class="text-center text-[12px] text-slate-700 font-medium mb-3">' + _escape(precio) + '</p>'

            // Selector de estilo de ocultamiento y miniatura
            +   '<div class="flex flex-wrap items-center gap-2 mb-3 text-xs">'
            +     '<span class="text-slate-600 font-semibold">Vendidos:</span>'
            +     '<button type="button" onclick="cambiarEstiloCuadroRifa(\'blanco\')" '
            +       'class="px-2 py-1 rounded border ' + (estiloActivoBlanco ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-700 border-slate-300') + '">'
            +       'Tapar en blanco'
            +     '</button>'
            +     '<button type="button" onclick="cambiarEstiloCuadroRifa(\'x\')" '
            +       'class="px-2 py-1 rounded border ' + (estiloActivoX ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-700 border-slate-300') + '">'
            +       'Marcar con X'
            +     '</button>'
            +     '<span class="text-slate-600 font-semibold ml-2">Miniatura:</span>'
            +     botonMini
            +   '</div>'

            // Cuadrícula 10 columnas
            +   '<div class="grid grid-cols-10 gap-1 sm:gap-1.5 p-2 sm:p-3 rounded-lg bg-slate-50 border border-slate-200">'
            +     celdas
            +   '</div>'

            // Pie con frase atractiva
            +   '<p class="mt-3 text-center text-sm font-medium text-slate-700">'
            +     '¡Elige tu número de la suerte antes de que se agoten! Mucho éxito a todos los participantes — Sol Accesorios'
            +   '</p>'
            +   '<p class="mt-1 text-center text-[11px] text-slate-400">' + _escape(URL_SOL) + '</p>'
            + '</form>'
        );
    }

    // ==================== RENDER PRINCIPAL ====================
    function renderRifas() {
        var cont = document.getElementById('rifasContainer');
        if (!cont) return;

        var state = _getState();
        var rifas = state.rifas || [];

        var puedeCrear = _puedeCrearRifas();

        var header = ''
            + '<div class="flex justify-between items-center mb-4">'
            +   '<h2 class="text-lg font-bold text-slate-800">🎟️ Rifas Activas</h2>'
            +   (puedeCrear
                    ? '<button onclick="openCrearRifaModal()" class="bg-rifas hover:bg-fuchsia-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition shadow-sm flex items-center gap-2">'
                        + '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4"></path></svg> Crear Rifa'
                        + '</button>'
                    : '<span class="text-xs text-slate-400">Solo el administrador puede crear rifas</span>')
            + '</div>';

        if (!rifas.length) {
            cont.innerHTML = header + '<div class="proveedor-empty">Sin rifas registradas. '
                + (puedeCrear ? 'Usa "Crear Rifa" para empezar.' : '') + '</div>';
            return;
        }

        cont.innerHTML = header + rifas.map(function (r) {
            return _rifaCardHtml(r, puedeCrear);
        }).join('');
    }

    function toggleNumerosRifa(rifaId) {
        var state = _getState();
        var rifa = (state.rifas || []).find(function (r) { return String(r.id) === String(rifaId); });
        if (!rifa) return;
        rifa._numerosExpandido = !rifa._numerosExpandido;
        renderRifas();
    }

    function toggleNumeroIndividualRifa(rifaId, numeroIdx) {
        var state = _getState();
        var rifa = (state.rifas || []).find(function (r) { return String(r.id) === String(rifaId); });
        if (!rifa) return;
        var n = (rifa.numeros || [])[parseInt(numeroIdx, 10)];
        if (!n) return;
        if (!_numeroReservado(n)) {
            _toast('ℹ️ Este número aún no está reservado', 'info');
            return;
        }
        if (!Array.isArray(rifa._numerosExpandidos)) rifa._numerosExpandidos = [];
        var idx = parseInt(numeroIdx, 10);
        var pos = rifa._numerosExpandidos.indexOf(idx);
        if (pos >= 0) {
            rifa._numerosExpandidos.splice(pos, 1);
        } else {
            rifa._numerosExpandidos.push(idx);
        }
        renderRifas();
    }

    function _panelNumeroExpandido(n, rifa, idx) {
        var estadoPago = n.estadoPago === 'pagado' ? 'pagado' : 'pendiente de pago';
        var estadoComision = n.estadoComision === 'liquidado' ? 'liquidado' : 'no liquidado';
        return ''
            + '<div class="mt-1 mb-2 px-3 py-2 rounded bg-white border border-slate-200 text-xs space-y-1">'
            +   '<div><span class="text-slate-500">Comprador:</span> <b class="text-slate-800">' + _escape(n.compradorNombre || '-') + '</b></div>'
            +   '<div><span class="text-slate-500">Teléfono:</span> <b class="text-slate-800">' + _escape(n.compradorTelefono || '-') + '</b></div>'
            +   '<div><span class="text-slate-500">Vendedor:</span> <b class="text-slate-800">' + _escape(n.vendedorNombre || '-') + '</b></div>'
            +   '<div><span class="text-slate-500">Organizador:</span> <b class="text-slate-800">' + _escape(n.organizadorNombre || '-') + '</b></div>'
            +   '<div class="flex gap-2 pt-1">'
            +     '<span class="inline-block bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded text-[10px]">Pago: ' + _escape(estadoPago) + '</span>'
            +     '<span class="inline-block bg-sky-100 text-sky-800 px-1.5 py-0.5 rounded text-[10px]">Comisión: ' + _escape(estadoComision) + '</span>'
            +   '</div>'
            + '</div>';
    }

    function _rifaCardHtml(rifa, puedeCrear) {
        if (!rifa || typeof rifa !== 'object') return '';
        var resumen = _resumenRifa(rifa);
        var activa = rifa.activa !== false;
        var puedeMensajes = _puedeEnviarMensajesRifa();
        var expandido = rifa._numerosExpandido === true;
        var expandidosIndividuales = Array.isArray(rifa._numerosExpandidos) ? rifa._numerosExpandidos : [];

        var titulo = _tituloPublicoRifa(rifa) || 'Rifa';
        var etiquetaSup = (rifa.etiqueta && String(rifa.etiqueta).trim()) || '';
        var miniSrc = _safeImgSrc(rifa.miniaturaDataUrl);

        var badgeActiva = activa
            ? '<span class="text-xs bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-full">Activa</span>'
            : '<span class="text-xs bg-slate-200 text-slate-600 px-2 py-0.5 rounded-full">Inactiva</span>';

        var contadores = ''
            + '<div class="grid grid-cols-2 md:grid-cols-4 gap-2 mb-3">'
            +   '<div class="bg-slate-50 border rounded p-2">'
            +     '<p class="text-[10px] uppercase text-slate-500 tracking-wide">Total</p>'
            +     '<p class="text-lg font-bold text-slate-800">' + resumen.total + '</p>'
            +   '</div>'
            +   '<div class="bg-emerald-50 border border-emerald-200 rounded p-2">'
            +     '<p class="text-[10px] uppercase text-emerald-700 tracking-wide">Vendidos</p>'
            +     '<p class="text-lg font-bold text-emerald-800">' + resumen.vendidos + '</p>'
            +   '</div>'
            +   '<div class="bg-amber-50 border border-amber-200 rounded p-2">'
            +     '<p class="text-[10px] uppercase text-amber-700 tracking-wide">Pendientes</p>'
            +     '<p class="text-lg font-bold text-amber-800">' + resumen.pendientes + '</p>'
            +   '</div>'
            +   '<div class="bg-sky-50 border border-sky-200 rounded p-2">'
            +     '<p class="text-[10px] uppercase text-sky-700 tracking-wide">Neto</p>'
            +     '<p class="text-lg font-bold text-sky-800">Q ' + _formatNumber(resumen.neto) + '</p>'
            +   '</div>'
            + '</div>';

        var resumenContable = ''
            + '<div class="text-xs text-slate-600 mb-3">'
            +   '<span class="mr-3">💵 Bruto pagado: <b>Q ' + _formatNumber(resumen.bruto) + '</b></span>'
            +   '<span class="mr-3">💸 Comisiones: <b>Q ' + _formatNumber(resumen.comisiones) + '</b></span>'
            +   '<span>🏦 Neto: <b>Q ' + _formatNumber(resumen.neto) + '</b></span>'
            + '</div>';

        var botonCuadro = ''
            + '<button onclick="abrirCuadroRifa(\'' + _escape(rifa.id) + '\')" class="text-xs bg-indigo-100 text-indigo-800 hover:bg-indigo-200 border border-indigo-300 px-2 py-1 rounded" title="Ver cuadro visual de disponibilidad">🎯 Ver Cuadro / Captura</button>';

        var botonEditar = puedeCrear
            ? '<button onclick="openEditarRifaModal(\'' + _escape(rifa.id) + '\')" class="text-xs bg-amber-100 text-amber-800 hover:bg-amber-200 border border-amber-300 px-2 py-1 rounded" title="Editar rifa">✏️ Editar</button>'
            : '';

        var numerosHtml = '';
        if (!expandido) {
            var pastillas = (rifa.numeros || []).map(function (n, idx) {
                var etiqueta = n.numeroEtiqueta || _formatearNumero(n.numeroValor, rifa.padLength);
                var reservado = _numeroReservado(n);
                var pagado = n.estadoPago === 'pagado';
                var claseCaja = reservado
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                    : 'bg-red-50 border-red-300 text-red-900';
                var badge = reservado
                    ? '<span class="inline-block bg-emerald-200 text-emerald-900 px-1.5 py-0.5 rounded text-[10px] font-semibold">Reservado</span>'
                    : '<span class="inline-block bg-red-200 text-red-900 px-1.5 py-0.5 rounded text-[10px] font-semibold">Disponible</span>';

                var flecha = reservado
                    ? '<button onclick="event.stopPropagation();toggleNumeroIndividualRifa(\'' + _escape(rifa.id) + '\',' + idx + ')" class="text-slate-600 hover:text-slate-900 px-0.5" title="Expandir/encoger datos">'
                        + (expandidosIndividuales.indexOf(idx) >= 0 ? '▼' : '▶')
                        + '</button>'
                    : '<span class="text-slate-400 px-0.5" title="Sin datos (número disponible)">▶</span>';

                var botones = ''
                    + '<button onclick="event.stopPropagation();editarNumeroRifa(\'' + _escape(rifa.id) + '\',' + idx + ')" class="text-slate-600 hover:text-primary p-1" title="Editar número">✏️</button>'
                    + '<button onclick="event.stopPropagation();actualizarEstadoNumeroRifa(\'' + _escape(rifa.id) + '\',' + idx + ',\'pagado\')" class="text-emerald-700 hover:text-emerald-900 p-1" title="Marcar pagado">✔️</button>'
                    + '<button onclick="event.stopPropagation();actualizarEstadoNumeroRifa(\'' + _escape(rifa.id) + '\',' + idx + ',\'pendiente de pago\')" class="text-amber-700 hover:text-amber-900 p-1" title="Marcar pendiente">⏳</button>';

                if (puedeMensajes) {
                    if (pagado) {
                        botones += '<button disabled class="text-fuchsia-300 bg-fuchsia-50 border border-fuchsia-200 px-1.5 py-0.5 rounded text-[10px] cursor-not-allowed opacity-60" title="Número ya pagado">💰 Cobrar</button>';
                    } else {
                        botones += '<button onclick="event.stopPropagation();cobrarNumeroRifa(\'' + _escape(rifa.id) + '\',' + idx + ')" class="text-fuchsia-800 bg-fuchsia-100 hover:bg-fuchsia-200 border border-fuchsia-300 px-1.5 py-0.5 rounded text-[10px]" title="Cobrar número">💰 Cobrar</button>';
                    }
                    botones += ''
                        + '<button onclick="event.stopPropagation();notificarCompraRifa(\'' + _escape(rifa.id) + '\',' + idx + ')" class="text-sky-700 hover:text-sky-900 p-1" title="Notificar reserva / compra">🎉</button>'
                        + '<button onclick="event.stopPropagation();notificarPagadoRifa(\'' + _escape(rifa.id) + '\',' + idx + ')" class="text-emerald-700 hover:text-emerald-900 p-1" title="Notificar pago procesado">💵</button>';
                }

                var onClickNumero = 'onclick="toggleNumeroIndividualRifa(\'' + _escape(rifa.id) + '\',' + idx + ')"';

                var panelDatos = (reservado && expandidosIndividuales.indexOf(idx) >= 0)
                    ? _panelNumeroExpandido(n, rifa, idx)
                    : '';

                return ''
                    + '<div class="border ' + claseCaja + ' rounded-lg">'
                    +   '<div class="flex items-center justify-between gap-2 px-2 py-1">'
                    +     '<div class="flex items-center gap-2 min-w-0">'
                    +       flecha
                    +       '<span ' + onClickNumero + ' class="font-mono text-sm font-bold cursor-pointer hover:underline" title="Click para expandir/encoger">'
                    +         _escape(etiqueta)
                    +       '</span>'
                    +       badge
                    +     '</div>'
                    +     '<div class="flex-shrink-0 whitespace-nowrap flex items-center gap-1">' + botones + '</div>'
                    +   '</div>'
                    +   panelDatos
                    + '</div>';
            }).join('');

            numerosHtml = ''
                + '<div class="ring-1 ring-slate-200 rounded-lg bg-white p-2 max-h-80 overflow-y-auto">'
                +   '<div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5">'
                +     (pastillas || '<div class="text-xs text-slate-400 py-2 text-center">Sin números</div>')
                +   '</div>'
                + '</div>';
        } else {
            var rows = (rifa.numeros || []).map(function (n, idx) {
                var estadoPago = n.estadoPago === 'pagado' ? 'pagado' : 'pendiente de pago';
                var estadoComision = n.estadoComision === 'liquidado' ? 'liquidado' : 'no liquidado';
                var reservado = _numeroReservado(n);
                var pagado = n.estadoPago === 'pagado';
                var claseCaja = reservado
                    ? 'bg-emerald-50 text-emerald-900'
                    : 'bg-red-50 text-red-900';
                var clasePago = estadoPago === 'pagado' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800';
                var claseComision = estadoComision === 'liquidado' ? 'bg-sky-100 text-sky-800' : 'bg-slate-100 text-slate-700';

                var botones = ''
                    + '<button onclick="editarNumeroRifa(\'' + _escape(rifa.id) + '\',' + idx + ')" class="text-slate-400 hover:text-primary p-1" title="Editar número">✏️</button>'
                    + '<button onclick="actualizarEstadoNumeroRifa(\'' + _escape(rifa.id) + '\',' + idx + ',\'pagado\')" class="text-emerald-500 hover:text-emerald-700 p-1" title="Marcar pagado">✔️</button>'
                    + '<button onclick="actualizarEstadoNumeroRifa(\'' + _escape(rifa.id) + '\',' + idx + ',\'pendiente de pago\')" class="text-amber-500 hover:text-amber-700 p-1" title="Marcar pendiente">⏳</button>';

                if (puedeMensajes) {
                    if (pagado) {
                        botones += '<button disabled class="text-fuchsia-300 bg-fuchsia-50 border border-fuchsia-200 px-1.5 py-0.5 rounded text-[10px] cursor-not-allowed opacity-60" title="Número ya pagado">💰 Cobrar</button>';
                    } else {
                        botones += '<button onclick="cobrarNumeroRifa(\'' + _escape(rifa.id) + '\',' + idx + ')" class="text-fuchsia-800 bg-fuchsia-100 hover:bg-fuchsia-200 border border-fuchsia-300 px-1.5 py-0.5 rounded text-[10px]" title="Cobrar número">💰 Cobrar</button>';
                    }
                    botones += ''
                        + '<button onclick="notificarCompraRifa(\'' + _escape(rifa.id) + '\',' + idx + ')" class="text-sky-500 hover:text-sky-700 p-1" title="Notificar reserva / compra">🎉</button>'
                        + '<button onclick="notificarPagadoRifa(\'' + _escape(rifa.id) + '\',' + idx + ')" class="text-emerald-600 hover:text-emerald-800 p-1" title="Notificar pago procesado">💵</button>';
                }

                return ''
                    + '<tr class="' + claseCaja + '">'
                    +   '<td class="px-2 py-1 font-mono text-xs font-semibold">' + _escape(n.numeroEtiqueta || _formatearNumero(n.numeroValor, rifa.padLength)) + '</td>'
                    +   '<td class="px-2 py-1 text-xs">' + _escape(n.compradorNombre || '') + '</td>'
                    +   '<td class="px-2 py-1 text-xs">' + _escape(n.compradorTelefono || '') + '</td>'
                    +   '<td class="px-2 py-1 text-xs">' + _escape(n.vendedorNombre || '') + '</td>'
                    +   '<td class="px-2 py-1 text-xs">' + _escape(n.organizadorNombre || '') + '</td>'
                    +   '<td class="px-2 py-1 text-xs">'
                    +     '<span class="inline-block ' + clasePago + ' px-1.5 py-0.5 rounded text-[10px]">' + _escape(estadoPago) + '</span>'
                    +   '</td>'
                    +   '<td class="px-2 py-1 text-xs">'
                    +     '<span class="inline-block ' + claseComision + ' px-1.5 py-0.5 rounded text-[10px]">' + _escape(estadoComision) + '</span>'
                    +   '</td>'
                    +   '<td class="px-2 py-1 text-center whitespace-nowrap">' + botones + '</td>'
                    + '</tr>';
            }).join('');

            numerosHtml = ''
                + '<div class="overflow-x-auto ring-1 ring-slate-200 rounded-lg max-h-96 overflow-y-auto">'
                +   '<table class="min-w-full divide-y divide-slate-200">'
                +     '<thead class="bg-slate-50 text-[10px] text-slate-500 uppercase tracking-wide text-left sticky top-0">'
                +       '<tr>'
                +         '<th class="px-2 py-1">Número</th>'
                +         '<th class="px-2 py-1">Comprador</th>'
                +         '<th class="px-2 py-1">Teléfono</th>'
                +         '<th class="px-2 py-1">Vendedor</th>'
                +         '<th class="px-2 py-1">Organizador</th>'
                +         '<th class="px-2 py-1">Pago</th>'
                +         '<th class="px-2 py-1">Comisión</th>'
                +         '<th class="px-2 py-1 text-center">Acciones</th>'
                +       '</tr>'
                +     '</thead>'
                +     '<tbody class="bg-white divide-y divide-slate-100">' + rows + '</tbody>'
                +   '</table>'
                + '</div>';
        }

        var chevron = expandido ? '▼' : '▶';

        var miniPreview = miniSrc
            ? '<img src="' + _escape(miniSrc) + '" alt="Miniatura" class="w-12 h-12 object-cover rounded border border-slate-200 mr-2" />'
            : '';

        return ''
            + '<div class="proveedor-card expanded mb-4" data-rifa-id="' + _escape(rifa.id) + '">'
            +   '<div class="proveedor-header">'
            +     '<div class="proveedor-header-left">'
            +       '<button onclick="toggleNumerosRifa(\'' + _escape(rifa.id) + '\')" class="text-slate-500 hover:text-slate-800 px-1 text-base" title="' + (expandido ? 'Contraer todos los números' : 'Expandir todos los números') + '">' + chevron + '</button>'
            +       '<div class="proveedor-avatar">🎟️</div>'
            +       miniPreview
            +       '<div class="min-w-0">'
            +         (etiquetaSup ? '<p class="text-[10px] uppercase tracking-wide text-slate-400">' + _escape(etiquetaSup) + '</p>' : '')
            +         '<p class="proveedor-nombre">' + _escape(titulo) + '</p>'
            +         '<p class="proveedor-vendedor">'
            +           'Rango: ' + _escape(_formatearNumero(rifa.desdeNum, rifa.padLength)) + ' – ' + _escape(_formatearNumero(rifa.hastaNum, rifa.padLength))
            +           ' · Costo: Q ' + _formatNumber(rifa.costoNumero || 0)
            +           ' · Comisión: Q ' + _formatNumber(rifa.comision || 0)
            +         '</p>'
            +       '</div>'
            +     '</div>'
            +     '<div class="proveedor-acciones flex items-center gap-1 flex-wrap justify-end">'
            +       badgeActiva
            +       botonCuadro
            +       botonEditar
            +       '<button class="danger" onclick="eliminarRifa(\'' + _escape(rifa.id) + '\')" title="Eliminar rifa">🗑️</button>'
            +     '</div>'
            +   '</div>'
            +   '<div class="proveedor-body" style="display:block;">'
            +     contadores
            +     resumenContable
            +     numerosHtml
            +   '</div>'
            + '</div>';
    }

    // ==================== MODAL CREAR RIFA ====================
    function openCrearRifaModal() {
        if (!_puedeCrearRifas()) {
            _toast('⛔ No tienes permiso para crear rifas', 'warning');
            return;
        }

        // Resetear buffers al abrir
        _bufferMiniatura = null;
        _bufferGaleria = [];

        _showModal(''
            + '<form onsubmit="guardarRifa(event)" class="p-5 max-h-[90vh] overflow-y-auto">'
            +   '<h3 class="text-lg font-bold mb-4">➕ Crear Rifa</h3>'
            +   '<div class="space-y-3">'
            +     '<input type="text" name="titulo" placeholder="Título principal (ej. Gran Rifa — Glock 17 Gen 6 Austria)" class="w-full border rounded p-2 text-sm">'
            +     '<input type="text" name="etiqueta" placeholder="Etiqueta superior (ej. Sorteo Activo · Lotería Santa Lucía)" class="w-full border rounded p-2 text-sm">'
            +     '<input type="text" name="descripcion" required placeholder="Descripción corta / respaldo del título" class="w-full border rounded p-2 text-sm">'
            +     '<textarea name="modoSorteo" placeholder="Modo del sorteo (ej. Se juega con los últimos 2 dígitos de Lotería Santa Lucía)" class="w-full border rounded p-2 text-sm min-h-[60px]"></textarea>'
            +     '<textarea name="descripcionDetallada" placeholder="Descripción detallada del premio" class="w-full border rounded p-2 text-sm min-h-[80px]"></textarea>'
            +     '<textarea name="especificaciones" placeholder="Especificaciones técnicas (una por línea)" class="w-full border rounded p-2 text-sm min-h-[80px] font-mono text-xs"></textarea>'
            +     '<div class="grid grid-cols-2 gap-2">'
            +       '<div>'
            +         '<label class="block text-[11px] font-semibold text-slate-600 mb-1">Desde</label>'
            +         '<input type="text" name="desdeRaw" required placeholder="00 o 1" class="w-full border rounded p-2 text-sm font-mono">'
            +       '</div>'
            +       '<div>'
            +         '<label class="block text-[11px] font-semibold text-slate-600 mb-1">Hasta</label>'
            +         '<input type="text" name="hastaRaw" required placeholder="99 o 500" class="w-full border rounded p-2 text-sm font-mono">'
            +       '</div>'
            +     '</div>'
            +     '<p class="text-[11px] text-slate-500 -mt-1">Usa ceros iniciales para conservar el formato (ej. "00" a "99").</p>'
            +     '<div class="grid grid-cols-2 gap-2">'
            +       '<div>'
            +         '<label class="block text-[11px] font-semibold text-slate-600 mb-1">Costo del número (Q)</label>'
            +         '<input type="number" name="costoNumero" step="0.01" min="0" value="0" class="w-full border rounded p-2 text-sm">'
            +       '</div>'
            +       '<div>'
            +         '<label class="block text-[11px] font-semibold text-slate-600 mb-1">Comisión por venta (Q)</label>'
            +         '<input type="number" name="comision" step="0.01" min="0" value="0" class="w-full border rounded p-2 text-sm">'
            +       '</div>'
            +     '</div>'
            +     '<div>'
            +       '<label class="block text-[11px] font-semibold text-slate-600 mb-1">Miniatura (opcional, se comprime a 480x480)</label>'
            +       '<input type="file" accept="image/*" onchange="window._rifaSubirMiniatura(this)" class="w-full border rounded p-2 text-xs">'
            +       '<div id="rifaMiniPreview" class="mt-2 text-xs text-slate-500">Sin miniatura</div>'
            +     '</div>'
            +     '<div>'
            +       '<label class="block text-[11px] font-semibold text-slate-600 mb-1">Galería (opcional, se comprime a 1024x1024)</label>'
            +       '<input type="file" accept="image/*" multiple onchange="window._rifaSubirGaleria(this)" class="w-full border rounded p-2 text-xs">'
            +       '<div id="rifaGalPreview" class="mt-2 grid grid-cols-4 gap-1"></div>'
            +     '</div>'
            +     '<p class="text-[11px] text-slate-500">El organizador/vendedor se asigna por número al editarlo. Los números nuevos empiezan vacíos.</p>'
            +   '</div>'
            +   '<div class="mt-5 flex justify-end gap-2">'
            +     '<button type="button" onclick="closeModal()" class="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded">Cancelar</button>'
            +     '<button type="submit" class="px-4 py-2 text-sm bg-rifas text-white rounded">Crear Rifa</button>'
            +   '</div>'
            + '</form>'
        );

        _renderBufferMiniatura();
        _renderBufferGaleria();
    }

    // ---- Buffers de imagen en modales ----
    function _renderBufferMiniatura() {
        var el = document.getElementById('rifaMiniPreview');
        if (!el) return;
        if (_bufferMiniatura && _safeImgSrc(_bufferMiniatura)) {
            el.innerHTML = ''
                + '<div class="flex items-center gap-2">'
                +   '<img src="' + _escape(_bufferMiniatura) + '" alt="Miniatura" class="max-h-24 rounded border" />'
                +   '<button type="button" onclick="window._rifaQuitarMiniatura()" class="text-xs bg-red-100 text-red-700 border border-red-300 px-2 py-1 rounded">Quitar</button>'
                + '</div>';
        } else {
            el.textContent = 'Sin miniatura';
        }
    }

    function _renderBufferGaleria() {
        var el = document.getElementById('rifaGalPreview');
        if (!el) return;
        if (!_bufferGaleria.length) {
            el.innerHTML = '';
            return;
        }
        el.innerHTML = _bufferGaleria.map(function (u, i) {
            return ''
                + '<div class="relative">'
                +   '<img src="' + _escape(u) + '" alt="Foto ' + (i + 1) + '" class="w-full h-16 object-cover rounded border" />'
                +   '<button type="button" onclick="window._rifaQuitarFotoGaleria(' + i + ')" class="absolute top-0 right-0 bg-red-600 text-white text-[10px] w-5 h-5 rounded-bl">✕</button>'
                + '</div>';
        }).join('');
    }

    window._rifaSubirMiniatura = function (input) {
        try {
            var f = input && input.files && input.files[0];
            if (!f) return;
            _comprimirImagenArchivo(f, MINI_MAX_LADO, MINI_MAX_LADO, MINI_CALIDAD)
                .then(function (dataUrl) {
                    _bufferMiniatura = dataUrl;
                    _renderBufferMiniatura();
                    var bytes = _estimarBytesDataUrl(dataUrl);
                    _toast('✅ Miniatura lista (~' + Math.round(bytes / 1024) + ' KB)', 'success');
                })
                .catch(function (err) {
                    _toast('⚠️ No se pudo procesar la miniatura: ' + (err && err.message ? err.message : ''), 'warning');
                });
        } catch (e) {
            console.warn('[rifas] Error en _rifaSubirMiniatura:', e);
        }
    };

    window._rifaQuitarMiniatura = function () {
        _bufferMiniatura = null;
        _renderBufferMiniatura();
    };

    window._rifaSubirGaleria = function (input) {
        try {
            var files = input && input.files ? Array.prototype.slice.call(input.files) : [];
            if (!files.length) return;
            var pendientes = files.length;
            var errores = 0;
            files.forEach(function (file) {
                _comprimirImagenArchivo(file, GAL_MAX_LADO, GAL_MAX_LADO, GAL_CALIDAD)
                    .then(function (dataUrl) {
                        _bufferGaleria.push(dataUrl);
                        _renderBufferGaleria();
                    })
                    .catch(function () {
                        errores++;
                    })
                    .then(function () {
                        pendientes--;
                        if (pendientes === 0) {
                            if (errores > 0) _toast('⚠️ ' + errores + ' imagen(es) no se pudieron procesar', 'warning');
                            else _toast('✅ Galería actualizada (' + _bufferGaleria.length + ' fotos)', 'success');
                        }
                    });
            });
        } catch (e) {
            console.warn('[rifas] Error en _rifaSubirGaleria:', e);
        }
    };

    window._rifaQuitarFotoGaleria = function (idx) {
        var i = parseInt(idx, 10);
        if (isNaN(i) || i < 0 || i >= _bufferGaleria.length) return;
        _bufferGaleria.splice(i, 1);
        _renderBufferGaleria();
    };

    // ==================== GUARDAR RIFA ====================
    function guardarRifa(e) {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        if (!_puedeCrearRifas()) {
            _toast('⛔ No tienes permiso para crear rifas', 'warning');
            return;
        }

        var state = _getState();
        var form = e && e.target ? e.target : null;
        if (!form) return;

        var data = Object.fromEntries(new FormData(form).entries());

        var descripcion = (data.descripcion || '').trim();
        var desdeRaw = String(data.desdeRaw || '').trim();
        var hastaRaw = String(data.hastaRaw || '').trim();
        var costoNumero = parseFloat(data.costoNumero);
        var comision = parseFloat(data.comision);

        if (!descripcion) {
            _toast('⚠️ La descripción es obligatoria', 'warning');
            return;
        }
        if (!/^\d+$/.test(desdeRaw) || !/^\d+$/.test(hastaRaw)) {
            _toast('⚠️ "Desde" y "Hasta" deben ser números enteros', 'warning');
            return;
        }

        var desdeNum = parseInt(desdeRaw, 10);
        var hastaNum = parseInt(hastaRaw, 10);
        if (!isFinite(desdeNum) || !isFinite(hastaNum) || hastaNum < desdeNum) {
            _toast('⚠️ "Hasta" debe ser mayor o igual que "Desde"', 'warning');
            return;
        }

        var total = hastaNum - desdeNum + 1;
        if (total > 1000) {
            if (!confirm('El rango tiene ' + total + ' números. ¿Continuar?')) return;
        }

        if (!isFinite(costoNumero) || costoNumero < 0) costoNumero = 0;
        if (!isFinite(comision) || comision < 0) comision = 0;

        // Validar peso de imágenes
        if (!_validarPesoImagenes(descripcion, _bufferMiniatura, _bufferGaleria)) {
            return;
        }

        var padLength = _detectarPadLength(desdeRaw, hastaRaw);

        var numeros = [];
        for (var v = desdeNum; v <= hastaNum; v++) {
            var etiqueta = _formatearNumero(v, padLength);
            numeros.push({
                numeroEtiqueta: etiqueta,
                numeroValor: v,
                compradorNombre: '',
                compradorTelefono: '',
                vendedorNombre: '',
                organizadorNombre: '',
                estadoPago: 'pendiente de pago',
                estadoComision: 'no liquidado'
            });
        }

        var titulo = (data.titulo || '').trim();
        var etiquetaSup = (data.etiqueta || '').trim();
        var modoSorteo = (data.modoSorteo || '').trim();
        var descripcionDetallada = (data.descripcionDetallada || '').trim();
        var especificaciones = (data.especificaciones || '').trim();

        state.rifas.push({
            id: _generarId('rifa'),
            titulo: titulo,
            etiqueta: etiquetaSup,
            descripcion: descripcion,
            modoSorteo: modoSorteo,
            descripcionDetallada: descripcionDetallada,
            especificaciones: especificaciones,
            miniaturaDataUrl: _bufferMiniatura || '',
            galeriaDataUrls: _bufferGaleria.slice(),
            desdeRaw: desdeRaw,
            hastaRaw: hastaRaw,
            desdeNum: desdeNum,
            hastaNum: hastaNum,
            padLength: padLength,
            costoNumero: Number(costoNumero.toFixed(2)),
            comision: Number(comision.toFixed(2)),
            organizador: '',
            activa: true,
            createdAt: Date.now(),
            numeros: numeros,
            _numerosExpandido: false,
            _numerosExpandidos: []
        });

        _bufferMiniatura = null;
        _bufferGaleria = [];

        _persistir();
        renderRifas();
        _closeModal();
        _toast('✅ Rifa creada con ' + total + ' números', 'success');
    }

    // ==================== EDITAR RIFA (metadatos) ====================
    function openEditarRifaModal(rifaId) {
        if (!_puedeCrearRifas()) {
            _toast('⛔ No tienes permiso para editar rifas', 'warning');
            return;
        }
        var state = _getState();
        var rifa = (state.rifas || []).find(function (r) { return String(r.id) === String(rifaId); });
        if (!rifa) { _toast('⚠️ Rifa no encontrada', 'warning'); return; }

        // Cargar buffers desde la rifa
        _bufferMiniatura = _safeImgSrc(rifa.miniaturaDataUrl) || null;
        _bufferGaleria = Array.isArray(rifa.galeriaDataUrls)
            ? rifa.galeriaDataUrls.map(_safeImgSrc).filter(function (u) { return u !== ''; })
            : [];

        var activa = rifa.activa !== false;

        _showModal(''
            + '<form onsubmit="guardarEdicionRifa(event, \'' + _escape(rifaId) + '\')" class="p-5 max-h-[90vh] overflow-y-auto">'
            +   '<h3 class="text-lg font-bold mb-2">✏️ Editar Rifa</h3>'
            +   '<p class="text-xs text-slate-500 mb-3">Rango fijo: ' + _escape(_formatearNumero(rifa.desdeNum, rifa.padLength)) + ' – ' + _escape(_formatearNumero(rifa.hastaNum, rifa.padLength)) + ' (no editable)</p>'
            +   '<div class="space-y-3">'
            +     '<input type="text" name="titulo" placeholder="Título principal" value="' + _escape(rifa.titulo || '') + '" class="w-full border rounded p-2 text-sm">'
            +     '<input type="text" name="etiqueta" placeholder="Etiqueta superior" value="' + _escape(rifa.etiqueta || '') + '" class="w-full border rounded p-2 text-sm">'
            +     '<input type="text" name="descripcion" required placeholder="Descripción corta" value="' + _escape(rifa.descripcion || '') + '" class="w-full border rounded p-2 text-sm">'
            +     '<textarea name="modoSorteo" placeholder="Modo del sorteo" class="w-full border rounded p-2 text-sm min-h-[60px]">' + _escape(rifa.modoSorteo || '') + '</textarea>'
            +     '<textarea name="descripcionDetallada" placeholder="Descripción detallada" class="w-full border rounded p-2 text-sm min-h-[80px]">' + _escape(rifa.descripcionDetallada || '') + '</textarea>'
            +     '<textarea name="especificaciones" placeholder="Especificaciones técnicas (una por línea)" class="w-full border rounded p-2 text-sm min-h-[80px] font-mono text-xs">' + _escape(rifa.especificaciones || '') + '</textarea>'
            +     '<div class="grid grid-cols-2 gap-2">'
            +       '<div>'
            +         '<label class="block text-[11px] font-semibold text-slate-600 mb-1">Costo del número (Q)</label>'
            +         '<input type="number" name="costoNumero" step="0.01" min="0" value="' + _escape(String(rifa.costoNumero || 0)) + '" class="w-full border rounded p-2 text-sm">'
            +       '</div>'
            +       '<div>'
            +         '<label class="block text-[11px] font-semibold text-slate-600 mb-1">Comisión por venta (Q)</label>'
            +         '<input type="number" name="comision" step="0.01" min="0" value="' + _escape(String(rifa.comision || 0)) + '" class="w-full border rounded p-2 text-sm">'
            +       '</div>'
            +     '</div>'
            +     '<label class="inline-flex items-center gap-2 text-xs text-slate-700">'
            +       '<input type="checkbox" name="activa" value="1" ' + (activa ? 'checked' : '') + ' /> Rifa activa'
            +     '</label>'
            +     '<div>'
            +       '<label class="block text-[11px] font-semibold text-slate-600 mb-1">Miniatura (480x480)</label>'
            +       '<input type="file" accept="image/*" onchange="window._rifaSubirMiniatura(this)" class="w-full border rounded p-2 text-xs">'
            +       '<div id="rifaMiniPreview" class="mt-2 text-xs text-slate-500">Sin miniatura</div>'
            +     '</div>'
            +     '<div>'
            +       '<label class="block text-[11px] font-semibold text-slate-600 mb-1">Galería (1024x1024)</label>'
            +       '<input type="file" accept="image/*" multiple onchange="window._rifaSubirGaleria(this)" class="w-full border rounded p-2 text-xs">'
            +       '<div id="rifaGalPreview" class="mt-2 grid grid-cols-4 gap-1"></div>'
            +     '</div>'
            +   '</div>'
            +   '<div class="mt-5 flex justify-end gap-2">'
            +     '<button type="button" onclick="closeModal()" class="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded">Cancelar</button>'
            +     '<button type="submit" class="px-4 py-2 text-sm bg-amber-600 text-white rounded">Guardar cambios</button>'
            +   '</div>'
            + '</form>'
        );

        _renderBufferMiniatura();
        _renderBufferGaleria();
    }

    function guardarEdicionRifa(e, rifaId) {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        if (!_puedeCrearRifas()) {
            _toast('⛔ No tienes permiso para editar rifas', 'warning');
            return;
        }
        var state = _getState();
        var rifa = (state.rifas || []).find(function (r) { return String(r.id) === String(rifaId); });
        if (!rifa) { _toast('⚠️ Rifa no encontrada', 'warning'); return; }

        var form = e && e.target ? e.target : null;
        if (!form) return;

        var data = Object.fromEntries(new FormData(form).entries());

        var descripcion = (data.descripcion || '').trim();
        if (!descripcion) {
            _toast('⚠️ La descripción es obligatoria', 'warning');
            return;
        }

        var costoNumero = parseFloat(data.costoNumero);
        var comision = parseFloat(data.comision);
        if (!isFinite(costoNumero) || costoNumero < 0) costoNumero = 0;
        if (!isFinite(comision) || comision < 0) comision = 0;

        if (!_validarPesoImagenes(descripcion, _bufferMiniatura, _bufferGaleria)) {
            return;
        }

        // Actualizar SOLO los campos editables.
        // NO tocar: id, desdeNum, hastaNum, padLength, createdAt, numeros.
        rifa.titulo = (data.titulo || '').trim();
        rifa.etiqueta = (data.etiqueta || '').trim();
        rifa.descripcion = descripcion;
        rifa.modoSorteo = (data.modoSorteo || '').trim();
        rifa.descripcionDetallada = (data.descripcionDetallada || '').trim();
        rifa.especificaciones = (data.especificaciones || '').trim();
        rifa.costoNumero = Number(costoNumero.toFixed(2));
        rifa.comision = Number(comision.toFixed(2));
        rifa.activa = data.activa === '1' || data.activa === 'on' || data.activa === true;
        rifa.miniaturaDataUrl = _bufferMiniatura || '';
        rifa.galeriaDataUrls = _bufferGaleria.slice();

        _bufferMiniatura = null;
        _bufferGaleria = [];

        _persistir();
        renderRifas();
        _closeModal();
        _toast('✅ Rifa actualizada', 'success');
    }

    // ==================== EDITAR NÚMERO DE RIFA ====================
    function editarNumeroRifa(rifaId, numeroIdx) {
        var state = _getState();
        var rifa = (state.rifas || []).find(function (r) { return String(r.id) === String(rifaId); });
        if (!rifa) { _toast('⚠️ Rifa no encontrada', 'warning'); return; }
        var n = (rifa.numeros || [])[numeroIdx];
        if (!n) { _toast('⚠️ Número no encontrado', 'warning'); return; }

        var etiqueta = n.numeroEtiqueta || _formatearNumero(n.numeroValor, rifa.padLength);

        _showModal(''
            + '<form onsubmit="guardarNumeroRifa(event, \'' + _escape(rifaId) + '\', ' + numeroIdx + ')" class="p-5 max-h-[90vh] overflow-y-auto">'
            +   '<h3 class="text-lg font-bold mb-2">✏️ Editar número ' + _escape(etiqueta) + '</h3>'
            +   '<p class="text-xs text-slate-500 mb-3">Rifa: <b>' + _escape(_tituloPublicoRifa(rifa)) + '</b></p>'
            +   '<div class="space-y-3">'
            +     '<input type="text" name="compradorNombre" placeholder="Nombre del comprador" value="' + _escape(n.compradorNombre || '') + '" class="w-full border rounded p-2 text-sm">'
            +     '<input type="text" name="compradorTelefono" placeholder="Teléfono del comprador" value="' + _escape(n.compradorTelefono || '') + '" class="w-full border rounded p-2 text-sm">'
            +     '<input type="text" name="vendedorNombre" placeholder="Nombre del vendedor" value="' + _escape(n.vendedorNombre || '') + '" class="w-full border rounded p-2 text-sm">'
            +     '<input type="text" name="organizadorNombre" placeholder="Nombre del organizador" value="' + _escape(n.organizadorNombre || '') + '" class="w-full border rounded p-2 text-sm">'
            +     '<div class="grid grid-cols-2 gap-2">'
            +       '<div>'
            +         '<label class="block text-[11px] font-semibold text-slate-600 mb-1">Estado de pago</label>'
            +         '<select name="estadoPago" class="w-full border rounded p-2 text-sm">'
            +           '<option value="pendiente de pago"' + (n.estadoPago === 'pendiente de pago' ? ' selected' : '') + '>pendiente de pago</option>'
            +           '<option value="pagado"' + (n.estadoPago === 'pagado' ? ' selected' : '') + '>pagado</option>'
            +         '</select>'
            +       '</div>'
            +       '<div>'
            +         '<label class="block text-[11px] font-semibold text-slate-600 mb-1">Estado de comisión</label>'
            +         '<select name="estadoComision" class="w-full border rounded p-2 text-sm">'
            +           '<option value="no liquidado"' + (n.estadoComision === 'no liquidado' ? ' selected' : '') + '>no liquidado</option>'
            +           '<option value="liquidado"' + (n.estadoComision === 'liquidado' ? ' selected' : '') + '>liquidado</option>'
            +         '</select>'
            +       '</div>'
            +     '</div>'
            +   '</div>'
            +   '<div class="mt-5 flex justify-end gap-2">'
            +     '<button type="button" onclick="closeModal()" class="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded">Cancelar</button>'
            +     '<button type="submit" class="px-4 py-2 text-sm bg-primary text-white rounded">Guardar</button>'
            +   '</div>'
            + '</form>'
        );
    }

    // ==================== GUARDAR NÚMERO DE RIFA ====================
    function guardarNumeroRifa(e, rifaId, numeroIdx) {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        var state = _getState();
        var rifa = (state.rifas || []).find(function (r) { return String(r.id) === String(rifaId); });
        if (!rifa) { _toast('⚠️ Rifa no encontrada', 'warning'); return; }
        var n = (rifa.numeros || [])[numeroIdx];
        if (!n) { _toast('⚠️ Número no encontrado', 'warning'); return; }

        var form = e && e.target ? e.target : null;
        if (!form) return;

        var data = Object.fromEntries(new FormData(form).entries());

        var estadoAnterior = n.estadoPago;

        n.compradorNombre = (data.compradorNombre || '').trim();
        n.compradorTelefono = (data.compradorTelefono || '').trim();
        n.vendedorNombre = (data.vendedorNombre || '').trim();
        n.organizadorNombre = (data.organizadorNombre || '').trim();
        n.estadoPago = data.estadoPago === 'pagado' ? 'pagado' : 'pendiente de pago';
        n.estadoComision = data.estadoComision === 'liquidado' ? 'liquidado' : 'no liquidado';

        _persistir();
        renderRifas();
        _closeModal();
        _toast('✅ Número actualizado', 'success');

        if (estadoAnterior !== 'pagado' && n.estadoPago === 'pagado') {
            _mensajePagadoModal(rifa, n);
        }
    }

    // ==================== ACTUALIZAR ESTADO RÁPIDO ====================
    function actualizarEstadoNumeroRifa(rifaId, numeroIdx, nuevoEstado) {
        var state = _getState();
        var rifa = (state.rifas || []).find(function (r) { return String(r.id) === String(rifaId); });
        if (!rifa) return;
        var n = (rifa.numeros || [])[numeroIdx];
        if (!n) return;

        var estadoAnteriorPago = n.estadoPago;

        if (nuevoEstado === 'pagado') {
            n.estadoPago = 'pagado';
        } else if (nuevoEstado === 'pendiente de pago') {
            n.estadoPago = 'pendiente de pago';
        } else if (nuevoEstado === 'liquidado') {
            n.estadoComision = 'liquidado';
        } else if (nuevoEstado === 'no liquidado') {
            n.estadoComision = 'no liquidado';
        } else {
            return;
        }

        _persistir();
        renderRifas();
        _toast('✅ Estado actualizado', 'success');

        if (estadoAnteriorPago !== 'pagado' && n.estadoPago === 'pagado') {
            _mensajePagadoModal(rifa, n);
        }
    }

    function notificarPagadoRifa(rifaId, numeroIdx) {
        if (!_puedeEnviarMensajesRifa()) {
            _toast('⛔ No tienes permiso para enviar mensajes de rifa', 'warning');
            return;
        }
        var state = _getState();
        var rifa = (state.rifas || []).find(function (r) { return String(r.id) === String(rifaId); });
        if (!rifa) return;
        var n = (rifa.numeros || [])[numeroIdx];
        if (!n) return;
        var mensaje = _mensajePagado(n, rifa);
        _mostrarMensajeModal({
            titulo: '💵 Notificar pago procesado',
            mensaje: mensaje,
            telefono: n.compradorTelefono || ''
        });
    }

    // ==================== COBRAR RIFA (cierre y liquidación) ====================
    function abrirCobrarRifa(rifaId) {
        if (!_esAdminOConPermisoRifas()) {
            _toast('⛔ No tienes permiso para cobrar rifas', 'warning');
            return;
        }
        var state = _getState();
        var rifa = (state.rifas || []).find(function (r) { return String(r.id) === String(rifaId); });
        if (!rifa) { _toast('⚠️ Rifa no encontrada', 'warning'); return; }

        var nums = rifa.numeros || [];
        var pagados = nums.filter(function (n) { return n.estadoPago === 'pagado'; });
        var comisionesPendientes = pagados.filter(function (n) { return n.estadoComision !== 'liquidado'; });
        var comisionUnitaria = Number(rifa.comision || 0);
        var brutoPagados = pagados.length * Number(rifa.costoNumero || 0);
        var comisionesPorLiquidar = comisionesPendientes.length * comisionUnitaria;
        var netoACobrar = Math.max(0, brutoPagados - comisionesPorLiquidar);

        var detalleHtml = ''
            + '<div class="grid grid-cols-2 gap-2 mb-3">'
            +   '<div class="bg-emerald-50 border border-emerald-200 rounded p-2">'
            +     '<p class="text-[10px] uppercase text-emerald-700">Números pagados</p>'
            +     '<p class="text-lg font-bold text-emerald-800">' + pagados.length + '</p>'
            +   '</div>'
            +   '<div class="bg-amber-50 border border-amber-200 rounded p-2">'
            +     '<p class="text-[10px] uppercase text-amber-700">Comisiones pendientes</p>'
            +     '<p class="text-lg font-bold text-amber-800">' + comisionesPendientes.length + '</p>'
            +   '</div>'
            +   '<div class="bg-slate-50 border rounded p-2">'
            +     '<p class="text-[10px] uppercase text-slate-500">Bruto cobrado</p>'
            +     '<p class="text-lg font-bold text-slate-800">Q ' + _formatNumber(brutoPagados) + '</p>'
            +   '</div>'
            +   '<div class="bg-sky-50 border border-sky-200 rounded p-2">'
            +     '<p class="text-[10px] uppercase text-sky-700">Neto a cobrar</p>'
            +     '<p class="text-lg font-bold text-sky-800">Q ' + _formatNumber(netoACobrar) + '</p>'
            +   '</div>'
            + '</div>'
            + '<p class="text-xs text-slate-600 mb-2">Comisiones por liquidar: <b>Q ' + _formatNumber(comisionesPorLiquidar) + '</b></p>';

        _showModal(''
            + '<div class="p-5 max-h-[90vh] overflow-y-auto">'
            +   '<h3 class="text-lg font-bold mb-2">💰 Cobrar / Cerrar Rifa</h3>'
            +   '<p class="text-sm text-slate-700 mb-3">Rifa: <b>' + _escape(_tituloPublicoRifa(rifa)) + '</b></p>'
            +   '<p class="text-xs text-slate-600 mb-3">'
            +     'Al confirmar, se marcarán todas las comisiones pendientes como <b>liquidadas</b> y la rifa quedará cerrada como cobrada. '
            +     'Asegúrate de haber liquidado los pagos con los vendedores antes de continuar.'
            +   '</p>'
            +   detalleHtml
            +   '<div class="mt-4 flex justify-end gap-2">'
            +     '<button type="button" onclick="closeModal()" class="px-3 py-2 text-sm bg-slate-200 text-slate-700 rounded">Cancelar</button>'
            +     '<button type="button" onclick="confirmarCobrarRifa(\'' + _escape(rifaId) + '\')" class="px-3 py-2 text-sm bg-fuchsia-600 text-white rounded">Confirmar cobro y liquidar comisiones</button>'
            +   '</div>'
            + '</div>'
        );
    }

    function confirmarCobrarRifa(rifaId) {
        if (!_esAdminOConPermisoRifas()) {
            _toast('⛔ No tienes permiso para cobrar rifas', 'warning');
            return;
        }
        var state = _getState();
        var rifa = (state.rifas || []).find(function (r) { return String(r.id) === String(rifaId); });
        if (!rifa) { _toast('⚠️ Rifa no encontrada', 'warning'); return; }
        if (!confirm('¿Confirmas el cobro y la liquidación de comisiones de esta rifa?')) return;

        var nums = rifa.numeros || [];
        nums.forEach(function (n) {
            if (n.estadoPago === 'pagado') {
                n.estadoComision = 'liquidado';
            }
        });
        rifa.cobrada = true;
        rifa.cobradaAt = Date.now();
        rifa.activa = false;

        _persistir();
        renderRifas();
        _closeModal();
        _toast('💰 Rifa cobrada y comisiones liquidadas', 'success');
    }

    // ==================== ELIMINAR RIFA ====================
    function eliminarRifa(rifaId) {
        if (!rifaId) return;
        if (!confirm('¿Eliminar esta rifa y todos sus números?')) return;
        var state = _getState();
        state.rifas = (state.rifas || []).filter(function (r) {
            return String(r.id) !== String(rifaId);
        });
        _persistir();
        renderRifas();
        _toast('Rifa eliminada', 'success');
    }

    // ==================== EXPOSICIÓN GLOBAL ====================
    var exports = {
        renderRifas: renderRifas,
        toggleNumerosRifa: toggleNumerosRifa,
        toggleNumeroIndividualRifa: toggleNumeroIndividualRifa,
        openCrearRifaModal: openCrearRifaModal,
        guardarRifa: guardarRifa,
        openEditarRifaModal: openEditarRifaModal,
        guardarEdicionRifa: guardarEdicionRifa,
        editarNumeroRifa: editarNumeroRifa,
        guardarNumeroRifa: guardarNumeroRifa,
        actualizarEstadoNumeroRifa: actualizarEstadoNumeroRifa,
        notificarCompraRifa: notificarCompraRifa,
        notificarPagadoRifa: notificarPagadoRifa,
        cobrarNumeroRifa: cobrarNumeroRifa,
        abrirCobrarRifa: abrirCobrarRifa,
        confirmarCobrarRifa: confirmarCobrarRifa,
        eliminarRifa: eliminarRifa,
        abrirCuadroRifa: abrirCuadroRifa,
        cambiarEstiloCuadroRifa: cambiarEstiloCuadroRifa,
        cambiarMiniaturaCuadroRifa: cambiarMiniaturaCuadroRifa
    };
    Object.keys(exports).forEach(function (k) {
        if (typeof window[k] !== 'function') {
            window[k] = exports[k];
        } else {
            console.log('[rifas] window.' + k + ' ya existía; se respeta.');
        }
    });

    // ==================== INICIALIZACIÓN DEFENSIVA ====================
    function _bootstrap() {
        try {
            var state = _getState();
            if (Array.isArray(state.rifas) && state.rifas.length > 0) {
                _sincronizarRifasPublicasSupabase();
            }

            var tabRifas = document.getElementById('tab-rifas');
            var isVisible = tabRifas && !tabRifas.classList.contains('hidden');
            if (isVisible && document.getElementById('rifasContainer')) {
                renderRifas();
            }
        } catch (e) {
            console.warn('[rifas] bootstrap warn:', e);
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', _bootstrap);
    } else {
        _bootstrap();
    }

    console.log('[rifas.js] Módulo Rifas v1.8 cargado correctamente.');
})();