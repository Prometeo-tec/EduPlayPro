import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
    Brain, Search, Grid, List, CreditCard, Eye,
    RefreshCw, ChevronLeft, CheckCircle2, XCircle,
    FileText, Link, Image as ImageIcon, Check, Trophy, Plus, Trash2, ChevronsLeft, RotateCcw,
    Play, Info, Zap, Edit3, Network, Type, Hash, Layout, Timer, Eraser, Send, Upload, Lightbulb, FileDown,
    BookMarked, Library, Pencil, BookCopy, GripVertical, Settings, AlertCircle,
    ChevronRight, Globe, ChevronDown, ExternalLink
} from 'lucide-react';
import { App as CapApp } from '@capacitor/app';
import { Preferences } from '@capacitor/preferences';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Browser } from '@capacitor/browser';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
import { auth, db } from './firebase';
import { doc, setDoc, getDocs, collection, query, where, orderBy, limit as firestoreLimit } from 'firebase/firestore';
import { onAuthStateChanged, signOut, signInWithCredential, GoogleAuthProvider } from 'firebase/auth';

const API_KEY = "AIzaSyCcU2jXcPPEqqp_tdcbVWCRwQB60fzNaBQ";

const App = () => {
    const [sourceType, setSourceType] = useState("topic");
    const [inputValue, setInputValue] = useState("");
    const [imageFiles, setImageFiles] = useState([]);
    const [loading, setLoading] = useState(false);
    const [gameData, setGameData] = useState(null);
    const [activeGame, setActiveGame] = useState(null);
    const [error, setError] = useState(null);
    const [aiWarning, setAiWarning] = useState(null);
    const [savedSessions, setSavedSessions] = useState([]);
    const [viewLibrary, setViewLibrary] = useState(false);
    const [duplicateWarning, setDuplicateWarning] = useState(null);
    const [draggedIndex, setDraggedIndex] = useState(null);
    const dragPointerRef = useRef(null);
    const scrollRequestIdRef = useRef(null);
    const [vagueConfirm, setVagueConfirm] = useState(null);
    const [sharingSession, setSharingSession] = useState(null);
    const [showSettings, setShowSettings] = useState(false);
    const [userApiKey, setUserApiKey] = useState("");
    const [courtesyUsage, setCourtesyUsage] = useState({ count: 0, date: new Date().toLocaleDateString() });
    const [showLimitModal, setShowLimitModal] = useState(false);
    const [bypassPass, setBypassPass] = useState("");
    const [showBypassInput, setShowBypassInput] = useState(false);
    const [renameModal, setRenameModal] = useState(null);
    const [deleteModal, setDeleteModal] = useState(null);
    const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
    const [renameValue, setRenameValue] = useState("");
    const [userApiUsage, setUserApiUsage] = useState({ count: 0, date: new Date().toLocaleDateString(), limitWarning: false });
    const [quotaExceededModal, setQuotaExceededModal] = useState(false);
    const [toast, setToast] = useState(null);
    const [user, setUser] = useState(null);
    const [isSyncing, setIsSyncing] = useState(false);

    // Progreso visual: mensajes rotativos durante la generación
    const [progressIndex, setProgressIndex] = useState(0);
    const [progressMessage, setProgressMessage] = useState("");
    const progressIntervalRef = useRef(null);

    // Notificaciones y background (intento de soporte donde esté disponible)
    const [notifyOnFinish, setNotifyOnFinish] = useState(false);
    const [finishStatus, setFinishStatus] = useState(null); // 'success' | 'error' | null
    const [finishMessage, setFinishMessage] = useState(null);

    // Sistema de Toast
    const showToast = (message, type = 'info', duration = 3000) => {
        const id = Date.now();
        setToast({ id, message, type });
        setTimeout(() => setToast(null), duration);
    };

    // Navegador in-app con Safe Search y contexto del tema de la sesión
    const openInAppSearch = async (query) => {
        try {
            // Extraer el tema central de la sesión desde el mapa mental generado por la IA
            const centralTopic = gameData?.mind_map?.central;
            // Agregar contexto del tema para que la búsqueda sea específica y no ambigua
            const fullQuery = centralTopic
                ? `${query} (sobre el tema: ${centralTopic})`
                : query;
            const url = `https://www.google.com/search?q=${encodeURIComponent(fullQuery)}&safe=strict`;
            await Browser.open({ url, presentationStyle: 'fullscreen' });
        } catch (e) {

        }
    };

    // Cargar persitencia inicial y Auth
    useEffect(() => {
        const loadPersisted = async () => {
            const sessions = await Preferences.get({ key: 'eduplay_sessions' });
            if (sessions.value) setSavedSessions(JSON.parse(sessions.value));

            const settings = await Preferences.get({ key: 'eduplay_settings' });
            if (settings.value) {
                const { apiKey, usage, userApiUsage: savedUserApiUsage } = JSON.parse(settings.value);
                if (apiKey) setUserApiKey(apiKey);
                if (usage) {
                    const today = new Date().toLocaleDateString();
                    if (usage.date === today) {
                        setCourtesyUsage(usage);
                    } else {
                        setCourtesyUsage({ count: 0, date: today });
                    }
                }
                // Cargar uso de API propia del usuario
                if (savedUserApiUsage) {
                    const today = new Date().toLocaleDateString();
                    if (savedUserApiUsage.date === today) {
                        setUserApiUsage(savedUserApiUsage);
                    } else {
                        setUserApiUsage({ count: 0, date: today, limitWarning: false });
                    }
                }
            }
        };

        loadPersisted();

        const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
            setUser(firebaseUser);
            if (firebaseUser) {
                syncSessionsFromCloud(firebaseUser.uid);
            }
        });

        return () => unsubscribe();
    }, []);

    const syncSessionsFromCloud = async (uid) => {
        setIsSyncing(true);
        try {
            const q = query(collection(db, "users", uid, "sessions"), orderBy("date", "desc"), firestoreLimit(50));
            const querySnapshot = await getDocs(q);
            const cloudSessions = [];
            querySnapshot.forEach((doc) => {
                cloudSessions.push(doc.data());
            });

            if (cloudSessions.length > 0) {
                setSavedSessions(prev => {
                    const localIds = new Set(prev.map(s => s.id));
                    const newSessions = [...prev];
                    cloudSessions.forEach(cs => {
                        if (!localIds.has(cs.id)) {
                            newSessions.push(cs);
                        }
                    });
                    newSessions.sort((a, b) => new Date(b.date) - new Date(a.date));
                    const final = newSessions.slice(0, 50);
                    Preferences.set({ key: 'eduplay_sessions', value: JSON.stringify(final) });
                    return final;
                });
            }
        } catch (e) {

        } finally {
            setIsSyncing(false);
        }
    };

    const loginWithGoogle = async () => {
        try {
            const result = await FirebaseAuthentication.signInWithGoogle();
            if (result.credential?.idToken) {
                const credential = GoogleAuthProvider.credential(result.credential.idToken);
                await signInWithCredential(auth, credential);
                showToast("¡Sesión iniciada con éxito!", "success");
            }
        } catch (e) {

            showToast("No se pudo iniciar sesión con Google.", "error");
        }
    };

    const handleLogout = async () => {
        try {
            await signOut(auth);
            setUser(null);
            showToast("Sesión cerrada.", "info");
        } catch (e) {

        }
    };

    // Auto-scroll durante el arrastre de sesiones en la biblioteca
    useEffect(() => {
        if (draggedIndex === null) return;

        const handleDragOverGlobal = (e) => {
            dragPointerRef.current = e.clientY;
        };

        const performAutoScroll = () => {
            if (dragPointerRef.current === null) {
                scrollRequestIdRef.current = requestAnimationFrame(performAutoScroll);
                return;
            }

            const threshold = 100; // px desde el borde
            const speed = 8;      // px por frame
            const winHeight = window.innerHeight;

            if (dragPointerRef.current < threshold) {
                // Scroll hacia arriba
                window.scrollBy(0, -speed);
            } else if (dragPointerRef.current > winHeight - threshold) {
                // Scroll hacia abajo
                window.scrollBy(0, speed);
            }

            scrollRequestIdRef.current = requestAnimationFrame(performAutoScroll);
        };

        window.addEventListener('dragover', handleDragOverGlobal);
        scrollRequestIdRef.current = requestAnimationFrame(performAutoScroll);

        return () => {
            window.removeEventListener('dragover', handleDragOverGlobal);
            if (scrollRequestIdRef.current) {
                cancelAnimationFrame(scrollRequestIdRef.current);
                scrollRequestIdRef.current = null;
            }
            dragPointerRef.current = null;
        };
    }, [draggedIndex]);

    // Sistema de mensajes dinámicos durante la carga de IA
    useEffect(() => {
        if (!loading) {
            if (progressIntervalRef.current) clearInterval(progressIntervalRef.current);
            setProgressIndex(0);
            setProgressMessage("");
            return;
        }

        const messages = [
            "Destilando sabiduría digital...",
            "Entrenando neuronas de silicio...",
            "Buscando la verdad entre unos y ceros...",
            "Afinando el algoritmo de la curiosidad...",
            "Desbloqueando niveles de conocimiento...",
            "Traduciendo el caos en aprendizaje...",
            "Hackeando el sistema de estudio tradicional...",
            "Cargando bibliotecas en un segundo...",
            "Optimizando el flujo de sinapsis artificial...",
            "Buscando café para los servidores...",
            "Organizando ideas en carpetas lógicas...",
            "Inyectando motivación en el código...",
            "Dibujando mapas entre conceptos lejanos...",
            "Desencriptando secretos educativos...",
            "Sintonizando la frecuencia del saber...",
            "Alimentando a los hámsters del procesador...",
            "Peinando el bigote de los filósofos...",
            "Abollando prejuicios sobre el estudio...",
            "Tejiendo una red de conceptos...",
            "Pulimentando los datos en bruto...",
            "Alineando los planetas del intelecto...",
            "Calculando la velocidad de la inspiración...",
            "Descifrando jeroglíficos modernos...",
            "Sumergiéndose en el océano de datos...",
            "Estratificando capas de comprensión...",
            "Calibrando el rayo de la inteligencia...",
            "Invocando a los musos del silicio...",
            "Escaneando el horizonte del saber...",
            "Procesando un 'EUREKA' inminente...",
            "Destilando la esencia del tema...",
            "Eliminando distracciones cuánticas...",
            "Sincronizando con el genio de Da Vinci...",
            "Horneando galletas de sabiduría...",
            "Afilando los lápices digitales...",
            "Cargando el condensador de flujo educativo...",
            "Navegando por autopistas de información...",
            "Construyendo puentes entre sinapsis...",
            "Limpiando el polvo de los libros virtuales...",
            "Ajustando el foco del aprendizaje...",
            "Buscando agujeros de gusano hacia el saber...",
            "Traduciendo binario a genialidad...",
            "Poniendo a prueba tu curiosidad...",
            "Explorando galaxias de ejercicios...",
            "Haciendo malabares con conceptos...",
            "Buscando la pieza que falta del puzzle...",
            "Despejando la X del aprendizaje...",
            "Preparando el escenario para tu éxito...",
            "Calentando los motores de la invención...",
            "Inspirando al algoritmo con poesía...",
            "Calculando el sentido de este estudio..."
        ];

        const getRandomIndex = (exclude) => {
            let next;
            do {
                next = Math.floor(Math.random() * messages.length);
            } while (next === exclude && messages.length > 1);
            return next;
        };

        let currentIdx = getRandomIndex(-1);
        setProgressMessage(messages[currentIdx]);
        setProgressIndex(currentIdx);

        progressIntervalRef.current = setInterval(() => {
            currentIdx = getRandomIndex(currentIdx);
            setProgressIndex(prev => prev + 1); // Incrementamos para disparar la animación vía key
            setProgressMessage(messages[currentIdx]);
        }, 5000);

        return () => {
            if (progressIntervalRef.current) clearInterval(progressIntervalRef.current);
        };
    }, [loading]);

    const saveSettings = async (apiKey, usage = courtesyUsage, userApiUsageData = userApiUsage) => {
        await Preferences.set({
            key: 'eduplay_settings',
            value: JSON.stringify({ apiKey, usage, userApiUsage: userApiUsageData })
        });
    };

    const handleSaveApiKey = async (newKey) => {
        setUserApiKey(newKey);
        await saveSettings(newKey);
        setShowSettings(false);
        showToast("¡Configuración guardada!", "success");
    };

    const handleBypass = async () => {
        if (bypassPass === 'Borgir@69') {
            const resetUsage = { count: 0, date: new Date().toLocaleDateString() };
            setCourtesyUsage(resetUsage);
            await saveSettings(userApiKey, resetUsage);
            setShowLimitModal(false);
            setBypassPass("");
            setShowBypassInput(false);
            showToast("Acceso administrador: Contador reiniciado.", "success");
        } else {
            showToast("Contraseña incorrecta.", "error");
        }
    };

    // Helpers para detección de similitud de temas (Robustez)
    const getKeywords = (text) => {
        if (!text || typeof text !== 'string') return new Set();
        const noiseWords = new Set(['de', 'la', 'el', 'un', 'una', 'y', 'en', 'para', 'a', 'los', 'las', 'del', 'con', 'por', 'sobre', 'al', 'lo', 'su', 'es', 'son', 'que', 'como', 'funcionalidad', 'funcionamiento', 'basico', 'conceptos', 'detalles', 'explicacion']);
        return new Set(
            text.toLowerCase()
                .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
                .replace(/[.,\/#!$%\^&\*;:{}=\-_`~()]/g, "")
                .split(/\s+/)
                .filter(word => word.length > 2 && !noiseWords.has(word))
        );
    };

    const calculateSimilarity = (set1, set2) => {
        if (set1.size === 0 || set2.size === 0) return 0;
        const intersection = new Set([...set1].filter(x => set2.has(x)));
        const union = new Set([...set1, ...set2]);
        return intersection.size / union.size;
    };

    // Helpers: URL validation and reachability
    const isValidUrl = (str) => {
        try {
            const u = new URL(str);
            return (u.protocol === 'http:' || u.protocol === 'https:') && u.hostname && u.hostname.includes('.');
        } catch (e) {
            return false;
        }
    };

    const checkUrlReachable = async (url, timeout = 4000) => {
        const tryFetchWithTimeout = async (opts) => {
            const controller = new AbortController();
            const id = setTimeout(() => controller.abort(), timeout);
            try {
                const resp = await fetch(url, { ...opts, signal: controller.signal });
                clearTimeout(id);
                return resp;
            } catch (err) {
                clearTimeout(id);
                throw err;
            }
        };

        // 1) Try HEAD normally (CORS-aware). If server allows, good indicator.
        try {
            try {
                const resp = await tryFetchWithTimeout({ method: 'HEAD' });
                if (resp && (resp.ok || resp.status === 405)) return true;
                if (resp && resp.type === 'opaque') return true; // opaque often means CORS blocked but server exists
            } catch (errHead) {
                // proceed to fallbacks
            }

            // 2) Try lightweight GET range (CORS-aware)
            try {
                const resp2 = await tryFetchWithTimeout({ method: 'GET', headers: { 'Range': 'bytes=0-0' } });
                if (resp2 && resp2.ok) return true;
                if (resp2 && resp2.type === 'opaque') return true;
            } catch (errGet) {
                // continue to no-cors fallback
            }

            // 3) As last resort, try `no-cors` mode to obtain an opaque response instead of a CORS error.
            try {
                const resp3 = await tryFetchWithTimeout({ method: 'GET', headers: { 'Range': 'bytes=0-0' }, mode: 'no-cors' });
                if (resp3 && resp3.type === 'opaque') return true;
            } catch (errNoCors) {
                // ignore
            }

            return false;
        } catch (e) {
            return false;
        }
    };

    const validateLinks = async (raw) => {
        const parts = raw.split(/\s+/).map(s => s.trim()).filter(Boolean);
        if (parts.length === 0) return { ok: false, reason: 'no_links' };

        const invalidFormat = parts.find(p => !isValidUrl(p));
        if (invalidFormat) return { ok: false, reason: 'format', link: invalidFormat };

        // 1. Detección instantánea de dominios restringidos (FEEDBACK INMEDIATO)
        const isGoogleRestrictedLink = (p) => {
            try {
                const u = new URL(p);
                const host = (u.hostname || '').toLowerCase();
                // Patrones conocidos que la IA (Gemini Flash) no puede ler directamente o son privados
                if (host.includes('google') || host.includes('notebook') || host.includes('whatsapp') || host.includes('share.google')) return true;
                return false;
            } catch (e) {
                return false;
            }
        };

        const googleLink = parts.find(p => isGoogleRestrictedLink(p));
        if (googleLink) {

            return { ok: false, reason: 'google_private', link: googleLink };
        }

        // 2. Solo si pasan la prueba de dominio, checamos red (EVITA ESPERAS SI EL LINK ESTÁ PROHIBIDO)
        const toCheck = parts.slice(0, 5); // Limitado a 5 para mayor velocidad
        const results = await Promise.all(toCheck.map(p => checkUrlReachable(p, 3000).catch(() => false)));
        const bad = toCheck.filter((p, i) => !results[i]);
        if (bad.length) return { ok: false, reason: 'unreachable', links: bad };

        return { ok: true, links: parts };
    };

    // Limpia el texto de entrada para ahorrar tokens eliminando HTML y espacios innecesarios
    const cleanInputText = (text) => {
        if (!text || typeof text !== 'string') return text;
        return text
            .replace(/<script\b[^>]*>([\s\S]*?)<\/script>/gmi, "") // Quitar scripts
            .replace(/<style\b[^>]*>([\s\S]*?)<\/style>/gmi, "")   // Quitar estilos
            .replace(/<[^>]+>/g, " ")                             // Quitar etiquetas HTML
            .replace(/\s+/g, " ")                                 // Colapsar espacios y saltos de línea
            .trim();
    };

    const isValidGeneratedData = (d) => {
        if (!d || typeof d !== 'object') return false;
        // Al menos uno de estos juegos debe tener contenido para considerar la sesión válida
        const hasFlashcards = Array.isArray(d.flashcards) && d.flashcards.length > 0;
        const hasQuiz = Array.isArray(d.quiz) && d.quiz.length > 0;
        const hasTrueFalse = Array.isArray(d.true_false) && d.true_false.length > 0;
        const hasSummary = typeof d.summary === 'string' && d.summary.length > 50;

        return hasFlashcards || hasQuiz || hasTrueFalse || hasSummary;
    };

    // Componente de error para juegos con datos corruptos
    const GameErrorView = ({ onExit, message = "Esta sesión no tiene datos para este juego." }) => (
        <div className="max-w-md mx-auto bg-white p-10 rounded-[3rem] shadow-xl text-center border-2 border-red-50">
            <div className="bg-red-100 w-20 h-20 rounded-full flex items-center justify-center text-red-500 mx-auto mb-8 animate-bounce">
                <AlertCircle size={40} />
            </div>
            <h3 className="text-2xl font-black text-slate-800 mb-4">¡Ups! Algo salió mal</h3>
            <p className="text-slate-500 font-medium mb-10 leading-relaxed">{message}</p>
            <button onClick={onExit} className="w-full bg-slate-800 text-white py-5 rounded-2xl font-black text-lg active:scale-95 transition-all shadow-lg flex items-center justify-center gap-3">
                <ChevronLeft size={20} /> Volver al menú
            </button>
        </div>
    );

    const openSession = (session) => {
        if (!session || !session.data) {
            showToast('Sesión inválida o corrupta.', 'error');
            return;
        }
        if (!isValidGeneratedData(session.data)) {
            showToast('Esta sesión no contiene juegos válidos.', 'error');
            return;
        }
        setGameData(session.data);
    };

    // Efecto para scroll al inicio al cambiar de pantalla/juego
    useEffect(() => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }, [activeGame, gameData]);

    // Manejo del botón atrás físico en Android
    useEffect(() => {
        let backListener;
        const setupListener = async () => {
            backListener = await CapApp.addListener('backButton', () => {
                if (duplicateWarning) {
                    setDuplicateWarning(null);
                } else if (activeGame) {
                    setActiveGame(null);
                } else if (viewLibrary) {
                    setViewLibrary(false);
                } else if (gameData) {
                    setGameData(null);
                } else {
                    CapApp.exitApp();
                }
            });
        };
        setupListener();
        return () => {
            if (backListener) backListener.remove();
        };
    }, [activeGame, gameData]);

    const resetAll = () => {
        setGameData(null);
        setActiveGame(null);
        setInputValue("");
        setImageFiles([]);
        setError(null);
    };

    const handleImagesChange = (e) => {
        const files = Array.from(e.target.files);
        const readers = files.map(file => {
            return new Promise((resolve) => {
                const reader = new FileReader();
                reader.onloadend = () => resolve(reader.result.split(',')[1]);
                reader.readAsDataURL(file);
            });
        });
        Promise.all(readers).then(base64Images => setImageFiles(prev => [...prev, ...base64Images]));
    };

    const exportSession = async (session) => {
        const fileName = `EduPlay_${session.title.replace(/[^a-zA-Z0-9\u00C0-\u024F]/g, '_').substring(0, 40)}.edu`;
        const content = JSON.stringify(session, null, 2);

        try {
            // Intentar guardar en carpeta de Descargas (Android 9 y anteriores / permisos)
            await Filesystem.writeFile({
                path: `Download/${fileName}`,
                data: content,
                directory: Directory.ExternalStorage,
                encoding: Encoding.UTF8,
                recursive: true
            });
            showToast(`✅ Guardado en Descargas: ${fileName}`, 'success', 5000);
        } catch (errExternal) {
            // Fallback: guardar en almacenamiento interno de la app (Android 10+)
            try {
                await Filesystem.writeFile({
                    path: fileName,
                    data: content,
                    directory: Directory.Documents,
                    encoding: Encoding.UTF8
                });
                const fileInfo = await Filesystem.getUri({
                    path: fileName,
                    directory: Directory.Documents
                });
                showToast(`✅ Guardado en Documentos: ${fileName}. Busécalo en la app de Archivos.`, 'success', 6000);

            } catch (errDocs) {
                // Último fallback: guardar en caché visible
                try {
                    await Filesystem.writeFile({
                        path: fileName,
                        data: content,
                        directory: Directory.Data,
                        encoding: Encoding.UTF8
                    });
                    showToast(`Sesion guardada como ${fileName}. Busca en Archivos > EduPlay.`, 'info', 5000);
                } catch (errFinal) {

                    showToast('No se pudo guardar el archivo. Intenta de nuevo.', 'error');
                }
            }
        }
    };

    const handleImportSession = (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = async (event) => {
            try {
                // Limpiar BOM y espacios para compatibilidad con .edu
                const raw = event.target.result.trim().replace(/^\uFEFF/, '');
                const imported = JSON.parse(raw);
                if (!imported.id || !imported.data) throw new Error("Formato inválido");
                const copy = [...savedSessions];
                if (!copy.find(s => s.id === imported.id)) {
                    copy.unshift(imported);
                    setSavedSessions(copy);
                    await Preferences.set({ key: 'eduplay_sessions', value: JSON.stringify(copy) });
                    showToast('¡Sesión importada con éxito!', 'success');
                    if (!viewLibrary) setViewLibrary(true);
                } else {
                    showToast('Esta sesión ya existe en tu biblioteca.', 'warning');
                }
            } catch (err) {

                showToast('Archivo inválido. Asegúrate de usar un archivo .edu exportado desde EduPlay.', 'error', 5000);
            }
        };
        reader.readAsText(file);
        // Limpiar el input para permitir volver a importar el mismo archivo
        e.target.value = '';
    };

    const handleTextFileChange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;

        setLoading(true);
        try {
            if (file.type === "application/pdf") {
                const arrayBuffer = await file.arrayBuffer();
                const pdf = await pdfjs.getDocument({ data: arrayBuffer }).promise;
                let fullText = "";
                for (let i = 1; i <= pdf.numPages; i++) {
                    const page = await pdf.getPage(i);
                    const content = await page.getTextContent();
                    const pageText = content.items.map(item => item.str).join(" ");
                    fullText += pageText + "\n";
                }
                setInputValue(prev => prev + (prev ? "\n\n" : "") + fullText);
            } else if (file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") {
                const arrayBuffer = await file.arrayBuffer();
                const result = await mammoth.extractRawText({ arrayBuffer });
                setInputValue(prev => prev + (prev ? "\n\n" : "") + result.value);
            } else {
                // Asumir texto plano para .edu u otros
                const text = await file.text();
                setInputValue(prev => prev + (prev ? "\n\n" : "") + text);
            }
        } catch (err) {

            setError("No se pudo leer el archivo. Asegúrate de que no esté protegido.");
        } finally {
            setLoading(false);
        }
    };

    const autoSaveSession = async (dataToSave, sourceContext) => {
        const title = sourceContext.trim().substring(0, 30) + (sourceContext.length > 30 ? "..." : "") || "Sesión de Imagen";
        const newSession = {
            id: Date.now().toString(),
            title: title,
            type: sourceType,
            source: sourceContext.trim(),
            date: new Date().toLocaleDateString(),
            data: dataToSave
        };

        const updated = [newSession, ...savedSessions].slice(0, 50);
        setSavedSessions(updated);
        await Preferences.set({ key: 'eduplay_sessions', value: JSON.stringify(updated) });

        // Backup en la nube si el usuario está logueado
        if (user) {
            try {
                await setDoc(doc(db, "users", user.uid, "sessions", newSession.id), newSession);
            } catch (e) {

                // Aquí podrías implementar un flag 'offline' si detectas falta de red
            }
        }
    };

    const confirmGeneration = async (forceGenerate = false, isVagueConfirmed = false) => {
        setDuplicateWarning(null);
        setVagueConfirm(null);

        // Validar límite de cortesía si no hay API Key propia
        if (!userApiKey) {
            const today = new Date().toLocaleDateString();
            if (courtesyUsage.date === today && courtesyUsage.count >= 5 && !forceGenerate) {
                setShowLimitModal(true);
                return;
            }
        }

        setLoading(true);
        setError(null);

        const currentKey = userApiKey || API_KEY;

        // Si es tipo 'link', validar enlaces antes de gastar recursos
        if (sourceType === 'link') {
            const v = await validateLinks(inputValue);
            if (!v.ok) {
                if (v.reason === 'no_links') {
                    showToast('No se detectaron enlaces. Pega los enlaces uno por línea.', 'warning');
                } else if (v.reason === 'format') {
                    showToast(`Enlace con formato inválido: ${v.link}`, 'warning', 6000);
                } else if (v.reason === 'google_private') {
                    showToast('Este enlace fue generado para compartir por alguna app y su contenido es protegido, abrelo y péga la URL pública.', 'warning', 8000);
                } else if (v.reason === 'unreachable') {
                    showToast(`Los siguientes enlaces no responden: ${v.links.slice(0, 3).join(', ')}`, 'error', 6000);
                } else {
                    showToast('Enlaces inválidos. Revisa y prueba de nuevo.', 'error', 6000);
                }
                setLoading(false);
                return;
            }
        }

        // Paso 1: Chequeo de Vaguedad
        if (!isVagueConfirmed && (sourceType === 'topic' || sourceType === 'text') && !forceGenerate) {
            try {
                const checkPrompt = `Analiza el siguiente tema o texto: "${inputValue.substring(0, 300)}".\n                ¿Es demasiado vago, corto o carece de contexto educativo para generar juegos profundos?\n                Responde ÚNICAMENTE con un JSON: {"isVague": boolean, "reason": "breve explicación en español"}`;

                const vResponse = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent?key=${currentKey}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ contents: [{ parts: [{ text: checkPrompt }] }] })
                });
                const vResult = await vResponse.json();
                const vText = vResult.candidates[0].content.parts[0].text.replace(/```json|```/g, "").trim();
                const vData = JSON.parse(vText);

                if (vData.isVague) {
                    setVagueConfirm({ reason: vData.reason });
                    setLoading(false);
                    return;
                }
            } catch (e) {

            }
        }


        if (!forceGenerate) {
            const inputKeywords = getKeywords(inputValue);
            let similarSession = null;
            let similarityType = null; // 'exact' | 'similar'

            // 1. Detección exacta y normalizada (rápida)
            const cleanStr = (s) => (s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
            const cleanInput = cleanStr(inputValue);
            
            const exactMatch = savedSessions.find(s => cleanStr(s.source) === cleanInput && s.source.length > 5);
            
            if (exactMatch) {
                similarSession = exactMatch;
                similarityType = 'exact';
            } else if (sourceType === 'topic' || sourceType === 'text') {
                // 2. Detección por similitud semántica (Jaccard Index)
                for (const session of savedSessions) {
                    // Si la sesión tiene tipo, solo comparar si es compatible. 
                    // Si no tiene tipo (legacy), permitimos la comparación si el input es tema/texto.
                    if (session.type && session.type !== 'topic' && session.type !== 'text') continue;
                    
                    const sessionKeywords = getKeywords(session.source);
                    const score = calculateSimilarity(inputKeywords, sessionKeywords);
                    
                    // Umbral ajustado a 0.45 para no ser tan permisivo con la variación
                    if (score > 0.45) {
                        similarSession = session;
                        similarityType = 'similar';
                        break;
                    }
                }
            }

            if (similarSession && sourceType !== 'image') {
                setDuplicateWarning({ session: similarSession, type: similarityType });
                setLoading(false);
                return;
            }
        }

        const commonInstructions = `Eres un experto en pedagogía. Genera contenido PROFUNDO basado en la información proporcionada.\n    
        Escalado Dinámico: Si hay mucha información, genera el máximo permitido. Si hay poca, genera lo que sea posible sin inventar.\n    
        Regla de Oro: JAMÁS inventes datos que no estén en la fuente o que no sean hechos universalmente ciertos.`;

        // Esquemas de respuesta para garantizar JSON válido y ahorrar tokens de instrucción
        const schemaKnowledge = {
            type: "OBJECT",
            properties: {
                warning: { type: "STRING", description: "Mensaje si el tema es insuficiente" },
                summary: { type: "STRING", description: "Resumen educativo estructurado (3-4 párrafos). Usa obligatoriamente '\\n\\n' para separar los párrafos." },
                mind_map: {
                    type: "OBJECT",
                    properties: {
                        central: { type: "STRING", description: "El gran tema central del mapa mental." },
                        nodes: {
                            type: "ARRAY",
                            description: "Generar nodos dinámicamente según la profundidad del tema (mínimo 4, máximo 8 ramas).",
                            items: {
                                type: "OBJECT",
                                properties: {
                                    idea: { type: "STRING", description: "Concepto clave de esta rama." },
                                    details: {
                                        type: "ARRAY",
                                        description: "Desglosar cada idea con todo su detalle relevante sin restricciones de cantidad (puede ser de 2 a 8 detalles importantes).",
                                        items: {
                                            type: "OBJECT",
                                            properties: {
                                                title: { type: "STRING" },
                                                info: { type: "STRING" }
                                            },
                                            required: ["title", "info"]
                                        }
                                    }
                                },
                                required: ["idea", "details"]
                            }
                        }
                    },
                    required: ["central", "nodes"]
                }
            },
            required: ["warning", "summary", "mind_map"]
        };

        const schemaGames = {
            type: "OBJECT",
            properties: {
                flashcards: { type: "ARRAY", description: "Debe contener 25 elementos.", items: { type: "OBJECT", properties: { q: { type: "STRING" }, a: { type: "STRING" } }, required: ["q", "a"] } },
                quiz: { type: "ARRAY", description: "Debe contener 25 preguntas cortas con 4 opciones cada una.", items: { type: "OBJECT", properties: { question: { type: "STRING" }, options: { type: "ARRAY", items: { type: "STRING" } }, correct: { type: "NUMBER" } }, required: ["question", "options", "correct"] } },
                memory: { type: "ARRAY", description: "Debe contener 15 pares de definiciones (30 objetos en total).", items: { type: "OBJECT", properties: { id: { type: "NUMBER" }, text: { type: "STRING" } }, required: ["id", "text"] } },
                true_false: { type: "ARRAY", description: "Debe contener 25 afirmaciones de falso o verdadero.", items: { type: "OBJECT", properties: { statement: { type: "STRING" }, isTrue: { type: "BOOLEAN" }, explanation: { type: "STRING" } }, required: ["statement", "isTrue", "explanation"] } },
                fill_blank: { type: "ARRAY", description: "Debe contener 15 oraciones incompletas.", items: { type: "OBJECT", properties: { sentence: { type: "STRING" }, missingWord: { type: "STRING" }, options: { type: "ARRAY", items: { type: "STRING" } } }, required: ["sentence", "missingWord", "options"] } },
                word_search: { type: "ARRAY", description: "Debe contener 25 palabras solas de una sola palabra.", items: { type: "STRING" } },
                cryptogram: { type: "ARRAY", description: "Debe contener 15 acertijos y sus respuestas cortas.", items: { type: "OBJECT", properties: { clue: { type: "STRING" }, answer: { type: "STRING" } }, required: ["clue", "answer"] } }
            },
            required: ["flashcards", "quiz", "memory", "true_false", "fill_blank", "word_search", "cryptogram"]
        };

        const cleanedInput = cleanInputText(inputValue);
        const userPrompt = sourceType === 'topic' ? `Genera juegos sobre el tema: ${cleanedInput}` :
            sourceType === 'text' ? `Genera juegos basados en este texto: ${cleanedInput}` :
                sourceType === 'link' ? `Analiza estos enlaces y genera juegos: ${cleanedInput}` :
                    "Analiza estas imágenes y crea los juegos educativos solicitados.";

        const createPayload = (system, schema) => {
            const p = {
                contents: [{ role: "user", parts: [{ text: userPrompt }] }],
                system_instruction: { parts: [{ text: system }] },
                generationConfig: {
                    response_mime_type: "application/json",
                    response_schema: schema
                }
            };
            if (sourceType === 'image') {
                p.contents[0].parts.push(...imageFiles.map(img => ({ inlineData: { mimeType: "image/png", data: img } })));
            }
            return p;
        };

        const executeQuery = async (system, schema, label) => {
            const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent?key=${currentKey}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(createPayload(system, schema))
            });
            const result = await response.json();
            if (!response.ok) {
                if (response.status === 429) {
                    userApiKey ? setQuotaExceededModal(true) : setShowLimitModal(true);
                }
                throw new Error(result.error?.message || `Error en hilo ${label}`);
            }
            const textResponse = result.candidates[0].content.parts[0].text;
            return JSON.parse(textResponse);
        };

        try {
            const [dataKnowledge, dataGames] = await Promise.all([
                executeQuery(commonInstructions + "\nGenera un resumen educativo de 4 párrafos y un mapa mental detallado.", schemaKnowledge, "Conocimiento"),
                executeQuery(commonInstructions + "\nGenera exactamente 25 flashcards, 25 preguntas de quiz, 15 pares de memoria (30 items), 25 de falso/verdadero, 15 de completar, 25 palabras de sopa y 15 criptogramas. NO generes menos de esa cantidad.", schemaGames, "Juegos")
            ]);

            const parsedData = { ...dataKnowledge, ...dataGames };

            if (!isValidGeneratedData(parsedData)) {

                showToast('Contenido insuficiente. Intenta con más texto o un tema diferente.', 'error', 7000);
                setLoading(false);
                return;
            }

            setGameData(parsedData);
            const w = parsedData.warning;
            if (w && w.length > 5 && !w.toLowerCase().includes("ninguna") && !w.toLowerCase().includes("no hay")) {
                setAiWarning(w);
            }
            await autoSaveSession(parsedData, inputValue);

            if (userApiKey) {
                const newUsage = { ...(userApiUsage || {}), count: ((userApiUsage?.count || 0) + 1), limitWarning: false };
                setUserApiUsage(newUsage);
                await saveSettings(userApiKey, courtesyUsage, newUsage);
            } else {
                const newUsage = { ...(courtesyUsage || {}), count: ((courtesyUsage?.count || 0) + 1) };
                setCourtesyUsage(newUsage);
                await saveSettings(userApiKey, newUsage);
            }

            setError(null);
            setLoading(false);
        } catch (err) {
            setError("Error al generar contenido. Reintenta en unos momentos.");
            setLoading(false);
        }
    };

    const generateGames = () => confirmGeneration(false);

    // --- TARJETAS DIDÁCTICAS ---
    const FlashcardsGame = ({ cards, summary }) => {
        if (!Array.isArray(cards) || cards.length === 0) {
            return <GameErrorView onExit={() => setActiveGame(null)} message="No hay tarjetas disponibles para este tema." />;
        }
        const shuffled = useMemo(() => {
            const list = [...cards].sort(() => Math.random() - 0.5).slice(0, 10);
            return list;
        }, [cards]);
        const [idx, setIdx] = useState(0);
        const [flipped, setFlipped] = useState(false);
        const [dragX, setDragX] = useState(0);
        const [isDragging, setIsDragging] = useState(false);
        const [exitX, setExitX] = useState(null);
        const startX = useRef(0);
        const containerRef = useRef(null);

        const onPointerDown = (e) => {
            if (exitX !== null) return;
            startX.current = e.clientX;
            setIsDragging(true);
        };

        const onPointerMove = (e) => {
            if (!isDragging || exitX !== null) return;
            const currentX = e.clientX;
            setDragX(currentX - startX.current);
        };

        const onPointerUp = (e) => {
            if (!isDragging || exitX !== null) return;
            setIsDragging(false);
            if (Math.abs(dragX) > 120) {
                const direction = dragX > 0 ? 1 : -1;
                // Ajustamos el límite para incluir la tarjeta de resumen (+1)
                if ((idx === shuffled.length && direction === 1) || (idx === 0 && direction === -1)) {
                    setDragX(0);
                } else {
                    handleExit(direction);
                }
            } else {
                setDragX(0);
            }
        };

        const handleExit = (direction) => {
            setExitX(direction * 500); // Lanzar fuera de pantalla
            setTimeout(() => {
                setIdx(prev => prev + direction);
                setDragX(0);
                setExitX(null);
                setFlipped(false);
            }, 300);
        };

        return (
            <div className="max-w-md mx-auto min-h-[550px] flex flex-col items-center">
                <div className="mb-8 w-full flex justify-between items-end">
                    <div>
                        <h2 className="text-3xl font-black text-slate-800 tracking-tight">Flashcards</h2>
                        <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">{idx + 1} de {shuffled.length}</p>
                    </div>
                    <div className="flex gap-1">
                        <div className="bg-indigo-100 p-2 rounded-lg text-indigo-600 animate-pulse"><Zap size={16} /></div>
                    </div>
                </div>

                <div
                    ref={containerRef}
                    className="relative w-full h-[400px] perspective-1000 select-none touch-none"
                    onPointerDown={onPointerDown}
                    onPointerMove={onPointerMove}
                    onPointerUp={onPointerUp}>

                    {/* Renderizamos hasta 3 tarjetas en la pila (fondo a frente) */}
                    {[2, 1, 0].map(offset => {
                        const cardIdx = idx + offset;
                        // Permitimos una tarjeta extra para el resumen al final
                        const isSummaryCard = cardIdx === shuffled.length;

                        if (cardIdx > shuffled.length) return null;

                        const isFront = offset === 0;
                        const card = isSummaryCard ? { q: "Resumen de Aprendizaje", a: summary || "No hay resumen disponible." } : shuffled[cardIdx];

                        // Estilos dinámicos para la tarjeta frontal (arrastre)
                        const rotation = isFront ? (dragX / 15) : 0;
                        const translateX = isFront ? (exitX !== null ? exitX : dragX) : 0;
                        const translateY = isFront ? 0 : (-offset * 12);
                        const scale = isFront ? 1 : (1 - offset * 0.05);
                        // const opacity = isFront ? 1 : (0.8 - offset * 0.2); // El fantasma desaparece, pero las de abajo no
                        const opacity = 1;

                        const handleCardClick = (e) => {
                            // Solo permitir tap si la tarjeta está en reposo (no arrastrando ni saliendo)
                            if (isFront && !isDragging && exitX === null && Math.abs(dragX) < 10) {
                                e.stopPropagation();
                                setFlipped(!flipped);
                            }
                        };

                        return (
                            <div key={cardIdx}
                                className={`absolute inset-0 transition-all ${isFront && !isDragging && exitX === null ? 'duration-500' : 'duration-0'} ${exitX !== null ? 'duration-300 ease-in' : ''}`}
                                style={{
                                    transform: `translateX(${translateX}px) translateY(${translateY}px) scale(${scale}) rotate(${rotation}deg)`,
                                    zIndex: 100 - offset,
                                    opacity: opacity,
                                    pointerEvents: isFront ? 'auto' : 'none'
                                }}>
                                <div
                                    onClick={handleCardClick}
                                    className={`relative w-full h-full ${isFront ? 'cursor-pointer' : 'cursor-default'} [transform-style:preserve-3d] transition-transform duration-700 ${isFront && flipped ? '[transform:rotateY(180deg)]' : ''}`}>
                                    {/* Cara A (Pregunta o Titulo Resumen) */}
                                    <div className={`absolute inset-0 border-2 rounded-[3rem] shadow-xl flex flex-col items-center justify-center p-12 text-center [backface-visibility:hidden] transition-colors ${isSummaryCard ? 'bg-slate-900 border-indigo-500 text-white' : 'bg-white border-slate-100 text-slate-700'}`}>
                                        <div className={`absolute top-8 ${isSummaryCard ? 'text-indigo-400' : 'text-slate-200'}`}><Brain size={40} /></div>
                                        {!isSummaryCard && (
                                            <button onClick={(e) => { e.stopPropagation(); openInAppSearch(card.q); }} className="absolute top-6 right-6 p-2 text-slate-200 active:text-indigo-400 transition-colors" title="Buscar más información">
                                                <Globe size={16} />
                                            </button>
                                        )}
                                        <p className={`text-2xl font-black leading-tight ${isSummaryCard ? 'text-indigo-100' : ''}`}>{card.q}</p>
                                        <div className={`absolute bottom-8 flex items-center gap-2 font-black text-[10px] tracking-widest uppercase ${isSummaryCard ? 'text-indigo-300' : 'text-slate-300'}`}>
                                            <RotateCcw size={14} /> Tocar para ver {isSummaryCard ? 'resumen' : 'respuesta'}
                                        </div>
                                    </div>
                                    {/* Cara B (Respuesta o Contenido Resumen) */}
                                    <div className={`absolute inset-0 rounded-[3rem] shadow-xl flex flex-col items-center justify-center p-12 text-center [backface-visibility:hidden] [transform:rotateY(180deg)] ${isSummaryCard ? 'bg-indigo-900 text-indigo-50' : 'bg-indigo-600 text-white'}`}>
                                        <div className="absolute top-8 opacity-20"><Zap size={40} /></div>
                                        {!isSummaryCard && (
                                            <button onClick={(e) => { e.stopPropagation(); openInAppSearch(card.q); }} className="absolute top-6 right-6 p-2 text-white/30 active:text-white/80 transition-colors" title="Buscar más información">
                                                <Globe size={16} />
                                            </button>
                                        )}
                                        <p className={`font-bold leading-relaxed ${isSummaryCard ? 'text-sm text-left overflow-y-auto max-h-[250px] pr-2 custom-scrollbar' : 'text-xl'}`}>{card.a}</p>
                                        <div className="absolute bottom-8 opacity-40 font-black text-[10px] tracking-widest uppercase">{isSummaryCard ? 'Fin de la Sesión' : 'Respuesta Correcta'}</div>
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>

                {/* Indicador de Ayuda Swipe */}
                <div className="mt-10 flex items-center gap-4 text-slate-400 animate-pulse">
                    <ChevronRight size={20} />
                    <span className="text-[10px] font-black uppercase tracking-[0.2em]">Desliza para navegar</span>
                    <RefreshCw size={16} className="rotate-90 pointer-events-none" />
                </div>
            </div>
        );
    };

    // --- CUESTIONARIO ---
    const QuizGame = ({ data }) => {
        if (!Array.isArray(data) || data.length === 0) {
            return <GameErrorView onExit={() => setActiveGame(null)} message="Este cuestionario no tiene preguntas generadas." />;
        }
        const randomizedData = useMemo(() => {
            const pool = [...data].sort(() => Math.random() - 0.5).slice(0, 10);
            return pool.map(q => {
                const correctText = q.options[q.correct];
                return { ...q, options: [...q.options].sort(() => Math.random() - 0.5), correctText };
            });
        }, [data]);

        const [current, setCurrent] = useState(0);
        const [selected, setSelected] = useState(null);
        const [score, setScore] = useState(0);
        const [finished, setFinished] = useState(false);
        const [history, setHistory] = useState([]);

        const handleAnswer = (opt) => {
            if (selected !== null) return;
            setSelected(opt);
            const isCorrect = opt === randomizedData[current].correctText;
            if (isCorrect) setScore(score + 1);

            setHistory([...history, {
                q: randomizedData[current].question,
                userAns: opt,
                correctAns: randomizedData[current].correctText,
                isCorrect
            }]);

            setTimeout(() => {
                if (current + 1 < randomizedData.length) {
                    setCurrent(current + 1);
                    setSelected(null);
                } else {
                    setFinished(true);
                }
            }, 1000);
        };

        if (finished) return (
            <div className="max-w-3xl mx-auto bg-white p-8 rounded-[3rem] shadow-xl">
                <h2 className="text-3xl font-black text-center mb-8 text-slate-800">Resultado: {score}/{randomizedData.length}</h2>
                <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-2">
                    {history.map((h, i) => (
                        <div key={i} className={`p-4 rounded-2xl border-2 ${h.isCorrect ? 'border-green-100 bg-green-50' : 'border-red-100 bg-red-50'}`}>
                            <div className="flex items-start justify-between gap-2">
                                <p className="font-bold text-slate-800 flex-1">{h.q}</p>
                                <button onClick={() => openInAppSearch(h.q)} className="p-1.5 text-slate-300 active:text-indigo-500 shrink-0 mt-0.5" title="Buscar más información">
                                    <Globe size={15} />
                                </button>
                            </div>
                            <div className="mt-2 text-xs flex flex-col gap-1">
                                <span className={h.isCorrect ? 'text-green-600 font-black' : 'text-red-600 font-black uppercase'}>
                                    Tu respuesta: {h.userAns}
                                </span>
                                {!h.isCorrect && (
                                    <span className="text-slate-500 font-black uppercase">
                                        Respuesta Correcta: {h.correctAns}
                                    </span>
                                )}
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        );

        return (
            <div className="max-w-2xl mx-auto bg-white p-10 rounded-[3rem] shadow-xl">
                <div className="w-full bg-slate-100 h-2 rounded-full mb-8 overflow-hidden">
                    <div className="bg-indigo-500 h-full transition-all duration-300" style={{ width: `${((current + 1) / randomizedData.length) * 100}%` }}></div>
                </div>
                <h3 className="text-2xl font-black text-slate-800 mb-8 leading-tight">{randomizedData[current].question}</h3>
                <div className="grid gap-3">
                    {randomizedData[current].options.map((opt, i) => {
                        const isCorrect = opt === randomizedData[current].correctText;
                        return (
                            <button key={i} onClick={() => handleAnswer(opt)}
                                className={`p-5 rounded-2xl text-left font-bold border-2 transition-all ${selected === opt
                                    ? (isCorrect ? 'bg-green-500 border-green-500 text-white' : 'bg-red-500 border-red-500 text-white')
                                    : (selected !== null && isCorrect ? 'bg-green-100 border-green-500 text-green-700' : 'bg-slate-50 border-slate-100 hover:border-indigo-200 text-slate-800')
                                    }`}>
                                {opt}
                            </button>
                        );
                    })}
                </div>
            </div>
        );
    };

    // --- MEMORAMA (20 TARJETAS / 10 PARES) ---
    const MemoryGame = ({ data }) => {
        if (!Array.isArray(data) || data.length < 2) {
            return <GameErrorView onExit={() => setActiveGame(null)} message="No hay suficientes conceptos para jugar Memorama." />;
        }
        const cards = useMemo(() => {
            // Tomamos 10 pares (20 tarjetas) y barajamos
            return [...data.slice(0, 20)].sort(() => Math.random() - 0.5);
        }, [data]);

        const [flipped, setFlipped] = useState([]);
        const [solved, setSolved] = useState([]);

        const handleFlip = (i) => {
            if (flipped.length === 2 || solved.includes(i) || flipped.includes(i)) return;
            const newFlipped = [...flipped, i];
            setFlipped(newFlipped);
            if (newFlipped.length === 2) {
                if (cards[newFlipped[0]].id === cards[newFlipped[1]].id) {
                    setSolved(prev => [...prev, ...newFlipped]);
                    setFlipped([]);
                } else {
                    setTimeout(() => setFlipped([]), 1000);
                }
            }
        };

        return (
            <div className="max-w-5xl mx-auto min-h-[500px]">
                <div className="mb-8 w-full bg-slate-100 h-3 rounded-full overflow-hidden shadow-inner flex items-center relative">
                    <div className="absolute inset-0 flex items-center justify-center text-[10px] font-black text-slate-400 mix-blend-multiply drop-shadow-sm uppercase tracking-widest z-10">Pares: {solved.length / 2} de 10</div>
                    <div className="bg-green-500 h-full transition-all duration-500" style={{ width: `${((solved.length / 2) / 10) * 100}%` }}></div>
                </div>
                <div className="grid grid-cols-4 md:grid-cols-5 gap-3 md:gap-4">
                    {cards.map((card, i) => {
                        const isFlipped = flipped.includes(i) || solved.includes(i);
                        return (
                            <div key={i} onClick={() => handleFlip(i)} className="aspect-square relative cursor-pointer [transform-style:preserve-3d] transition-all duration-500 hover:scale-[1.02]" style={{ transform: isFlipped ? 'rotateY(180deg)' : '' }}>
                                <div className={`absolute inset-0 bg-slate-800 rounded-2xl shadow-md border-2 border-slate-700 flex items-center justify-center [backface-visibility:hidden] ${solved.includes(i) ? 'opacity-0' : 'opacity-100'}`}>
                                    <Brain className="text-slate-600 opacity-50" size={32} />
                                </div>
                                <div className={`absolute inset-0 bg-white rounded-2xl shadow-md border-2 p-2 flex items-center justify-center text-center [backface-visibility:hidden] [transform:rotateY(180deg)] transition-colors ${solved.includes(i) ? 'border-green-400 bg-green-50 opacity-60' : 'border-indigo-200'}`}>
                                    <span className={`text-[10px] md:text-sm font-bold ${solved.includes(i) ? 'text-green-700' : 'text-slate-700'} leading-tight line-clamp-4`}>{card.text}</span>
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>
        );
    };

    // --- V O F CON TEMPORIZADOR ---
    const TrueFalseGame = ({ data }) => {
        if (!Array.isArray(data) || data.length === 0) {
            return <GameErrorView onExit={() => setActiveGame(null)} message="Este juego no tiene afirmaciones de Verdadero/Falso." />;
        }
        const randomizedPool = useMemo(() => {
            return [...data].sort(() => Math.random() - 0.5).slice(0, 10);
        }, [data]);

        const [idx, setIdx] = useState(0);
        const [timeLeft, setTimeLeft] = useState(5);
        const [feedback, setFeedback] = useState(null);
        const [score, setScore] = useState(0);
        const [finished, setFinished] = useState(false);
        const [history, setHistory] = useState([]);
        const timerRef = useRef(null);

        useEffect(() => {
            if (finished || feedback) return;
            if (timeLeft <= 0) { handleAnswer(null); return; }
            timerRef.current = setInterval(() => setTimeLeft(prev => prev - 1), 1000);
            return () => clearInterval(timerRef.current);
        }, [timeLeft, feedback, finished]);

        const handleAnswer = (val) => {
            if (feedback) return;
            clearInterval(timerRef.current);
            const isCorrect = val === randomizedPool[idx].isTrue;
            if (isCorrect) setScore(prev => prev + 1);
            setFeedback(isCorrect ? 'correct' : 'wrong');

            setHistory(prev => [...prev, {
                q: randomizedPool[idx].statement,
                userAns: val === true ? 'CIERTO' : val === false ? 'FALSO' : 'TIEMPO AGOTADO',
                correctAns: randomizedPool[idx].isTrue ? 'CIERTO' : 'FALSO',
                isCorrect,
                explanation: randomizedPool[idx].explanation
            }]);

            setTimeout(() => {
                if (idx + 1 < randomizedPool.length) {
                    setIdx(idx + 1);
                    setTimeLeft(5);
                    setFeedback(null);
                } else {
                    setFinished(true);
                }
            }, 1200);
        };

        if (finished) return (
            <div className="max-w-3xl mx-auto bg-white p-8 rounded-[3rem] shadow-xl">
                <div className="text-center mb-8">
                    <Trophy size={48} className="mx-auto text-yellow-500 mb-2" />
                    <h2 className="text-3xl font-black text-slate-800">Resultado: {score}/{randomizedPool.length}</h2>
                </div>
                <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-2">
                    {history.map((h, i) => (
                        <div key={i} className={`p-4 rounded-2xl border-2 ${h.isCorrect ? 'border-green-100 bg-green-50' : 'border-red-100 bg-red-50'}`}>
                            <div className="flex items-start justify-between gap-2">
                                <p className="font-bold text-slate-800 flex-1">{h.q}</p>
                                <button onClick={() => openInAppSearch(h.q)} className="p-1.5 text-slate-300 active:text-indigo-500 shrink-0 mt-0.5" title="Buscar más información">
                                    <Globe size={15} />
                                </button>
                            </div>
                            <div className="mt-2 text-xs flex flex-col gap-1">
                                <span className={h.isCorrect ? 'text-green-600 font-black' : 'text-red-600 font-black uppercase'}>
                                    Tu respuesta: {h.userAns}
                                </span>
                                {!h.isCorrect && (
                                    <span className="text-slate-500 font-black uppercase">
                                        Respuesta Correcta: {h.correctAns}
                                    </span>
                                )}
                                {h.explanation && <span className="text-indigo-600 italic mt-1 font-medium bg-white p-2 rounded-lg">{h.explanation}</span>}
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        );

        return (
            <div className="max-w-lg mx-auto bg-white p-12 rounded-[4rem] shadow-xl text-center border border-slate-100 min-h-[500px] flex flex-col">
                <div className="mb-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-left">
                    PREGUNTA {idx + 1} DE {randomizedPool.length}
                </div>
                <div className="flex justify-center mb-8">
                    <div className={`w-16 h-16 rounded-full flex items-center justify-center font-black text-2xl border-4 transition-all duration-300 ${timeLeft < 3 ? 'border-red-500 text-red-500 animate-pulse' : 'border-indigo-500 text-indigo-500'}`}>
                        {timeLeft}
                    </div>
                </div>
                <h3 className={`text-2xl font-black mb-12 flex-1 flex items-center justify-center transition-colors duration-300 ${feedback === 'correct' ? 'text-green-500' : feedback === 'wrong' ? 'text-red-500' : 'text-slate-800'}`}>
                    {randomizedPool[idx].statement}
                </h3>
                <div className="flex gap-4">
                    <button onClick={() => handleAnswer(true)} className="flex-1 bg-green-500 text-white py-6 rounded-3xl font-black text-xl hover:scale-105 active:scale-95 transition-all shadow-lg">CIERTO</button>
                    <button onClick={() => handleAnswer(false)} className="flex-1 bg-red-500 text-white py-6 rounded-3xl font-black text-xl hover:scale-105 active:scale-95 transition-all shadow-lg">FALSO</button>
                </div>
            </div>
        );
    };

    // --- COMPLETAR (15 FRASES) ---
    const FillBlankGame = ({ data }) => {
        if (!Array.isArray(data) || data.length === 0) {
            return <GameErrorView onExit={() => setActiveGame(null)} message="No hay frases para completar en esta sesión." />;
        }
        const randomizedData = useMemo(() => {
            return [...data].sort(() => Math.random() - 0.5).slice(0, 10).map(item => ({
                ...item,
                options: [...item.options].sort(() => Math.random() - 0.5)
            }));
        }, [data]);

        const [idx, setIdx] = useState(0);
        const [selected, setSelected] = useState(null);
        const [showNext, setShowNext] = useState(false);
        const [history, setHistory] = useState([]);
        const [finished, setFinished] = useState(false);

        const handleSelect = (opt) => {
            if (showNext) return;
            setSelected(opt);
            setShowNext(true);
            const isCorrect = opt === randomizedData[idx].missingWord;
            setHistory(prev => [...prev, {
                sentenceArray: randomizedData[idx].sentence.split('___'),
                userAns: opt,
                correctAns: randomizedData[idx].missingWord,
                isCorrect
            }]);

            setTimeout(() => {
                if (idx + 1 < randomizedData.length) {
                    setIdx(idx + 1);
                    setSelected(null);
                    setShowNext(false);
                } else {
                    setFinished(true);
                }
            }, 1200);
        };

        if (finished) {
            const score = history.filter(h => h.isCorrect).length;
            return (
                <div className="max-w-3xl mx-auto bg-white p-8 rounded-[3rem] shadow-xl flex flex-col h-[70vh] min-h-[500px]">
                    <div className="text-center mb-8 shrink-0">
                        <Trophy size={48} className="mx-auto text-yellow-500 mb-2" />
                        <h2 className="text-3xl font-black text-slate-800">Resultado: {score}/{randomizedData.length}</h2>
                    </div>
                    <div className="flex-1 w-full overflow-y-auto pr-2">
                        <div className="space-y-4">
                            {history.map((h, i) => (
                                <div key={i} className={`p-4 rounded-2xl border-2 ${h.isCorrect ? 'border-green-100 bg-green-50' : 'border-red-100 bg-red-50'} text-slate-800`}>
                                    <div className="flex items-start justify-between gap-2 mb-1">
                                        <p className="font-bold leading-relaxed flex-1">
                                            {h.sentenceArray[0]}
                                            <span className={`px-2 mx-1 rounded font-black ${h.isCorrect ? 'bg-green-200 text-green-800' : 'bg-red-200 text-red-800 line-through'}`}>{h.userAns}</span>
                                            {!h.isCorrect && <span className="px-2 mx-1 rounded font-black bg-green-200 text-green-800">{h.correctAns}</span>}
                                            {h.sentenceArray[1]}
                                        </p>
                                        <button onClick={() => openInAppSearch(h.sentenceArray.join(h.correctAns))} className="p-1.5 text-slate-300 active:text-indigo-500 shrink-0 mt-0.5" title="Buscar más información">
                                            <Globe size={15} />
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            );
        }

        return (
            <div className="max-w-xl mx-auto bg-white p-12 rounded-[3rem] shadow-xl border border-slate-100 min-h-[500px] flex flex-col justify-between">
                <div>
                    <p className="text-[10px] font-black text-slate-400 mb-4 uppercase tracking-widest">EJERCICIO {idx + 1} DE {randomizedData.length}</p>
                    <h3 className="text-2xl font-black text-slate-800 mb-10 leading-relaxed">
                        {randomizedData[idx].sentence.split('___').map((p, i) => (
                            <React.Fragment key={i}>
                                {p} {i === 0 && <span className={`px-4 py-1 mx-1 rounded-xl border-2 border-dashed transition-all ${selected ? 'border-indigo-500 text-indigo-600 bg-indigo-50' : 'border-slate-300 text-transparent'}`}>{selected || '...'}</span>}
                            </React.Fragment>
                        ))}
                    </h3>
                    <div className="grid gap-3">
                        {randomizedData[idx].options.map((opt, i) => {
                            const isCorrect = opt === randomizedData[idx].missingWord;
                            return (
                                <button key={i} onClick={() => handleSelect(opt)}
                                    className={`p-4 rounded-2xl font-bold border-2 transition-all ${selected === opt
                                        ? (isCorrect ? 'bg-green-500 border-green-500 text-white' : 'bg-red-500 border-red-500 text-white')
                                        : (showNext && isCorrect ? 'bg-green-100 border-green-500 text-green-700' : 'bg-slate-50 border-slate-100 hover:border-indigo-200 text-slate-800')
                                        }`}>
                                    {opt}
                                </button>
                            );
                        })}
                    </div>
                </div>
            </div>
        );
    };

    // --- SOPA DE LETRAS MEJORADA ---
    const WordSearchGame = ({ data, onExit }) => {
        if (!Array.isArray(data) || data.length === 0) {
            return <GameErrorView onExit={onExit} message="No hay palabras clave para generar la sopa de letras." />;
        }
        // Seleccionar 10 palabras al azar de las 15
        const selectedWords = useMemo(() => {
            if (!data || data.length === 0) return [];
            const shuffled = [...data].sort(() => Math.random() - 0.5);
            return shuffled.slice(0, Math.min(10, shuffled.length));
        }, [data]);

        const maxWordLen = selectedWords && selectedWords.length ? Math.max(...selectedWords.map(w => w.length)) : 5;
        const size = Math.max(12, maxWordLen + 2);
        const [foundWords, setFoundWords] = useState([]);
        const [surrenderedWords, setSurrenderedWords] = useState([]);
        const [hintedWords, setHintedWords] = useState([]);
        const [selectedCells, setSelectedCells] = useState([]);
        const [foundCells, setFoundCells] = useState([]);
        const [surrenderedCells, setSurrenderedCells] = useState([]);
        const [isSelecting, setIsSelecting] = useState(false);
        const [finished, setFinished] = useState(false);
        const [finalScore, setFinalScore] = useState(0);
        const [surrenderModal, setSurrenderModal] = useState(null);
        const selectionRef = useRef([]);
        const startCellRef = useRef(null);
        const directionRef = useRef(null);
        const gridRef = useRef(null);

        // Calcular puntaje cuando las palabras cambien
        useEffect(() => {
            if (foundWords.length + surrenderedWords.length === selectedWords.length && !finished) {
                // Calcular score: 1 punto por palabra encontrada, menos 1 si tiene pista
                let score = 0;
                for (const word of selectedWords) {
                    if (foundWords.includes(word)) {
                        // Si se encontró pero tiene pista, restar 1
                        score += hintedWords.includes(word) ? 0 : 1;
                    } else if (surrenderedWords.includes(word)) {
                        // Si se rindió, no suma puntos
                        score += 0;
                    }
                }
                setFinalScore(score);
                setFinished(true);
            }
        }, [foundWords, surrenderedWords, selectedWords, hintedWords, finished]);

        // Build grid and coords — improved placement and preserve 'ñ'
        const { grid, wordCoords } = useMemo(() => {
            let g = Array.from({ length: size }, () => Array(size).fill(''));
            let coords = {};
            const alphabet = "ABCDEFGHIJKLMNÑOPQRSTUVWXYZ";

            const normalizePreserveEnye = (str) => {
                if (!str) return '';
                const tL = '<<<ENYE_L>>>';
                const tU = '<<<ENYE_U>>>';
                let s = str.replace(/ñ/g, tL).replace(/Ñ/g, tU);
                s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
                s = s.replace(new RegExp(tL, 'g'), 'ñ').replace(new RegExp(tU, 'g'), 'Ñ');
                return s.toUpperCase();
            };

            // Place longer words first to improve fit
            const words = [...selectedWords].sort((a, b) => normalizePreserveEnye(b).length - normalizePreserveEnye(a).length);

            words.forEach((orig) => {
                const word = normalizePreserveEnye(orig);
                let placed = false;
                let attempts = 0;
                const dirs = [[0, 1], [1, 0], [1, 1], [-1, 1]];
                while (!placed && attempts < 1000) {
                    const dir = dirs[Math.floor(Math.random() * dirs.length)];
                    const row = Math.floor(Math.random() * size);
                    const col = Math.floor(Math.random() * size);

                    const endRow = row + dir[0] * (word.length - 1);
                    const endCol = col + dir[1] * (word.length - 1);

                    if (endRow >= 0 && endRow < size && endCol >= 0 && endCol < size) {
                        let canPlace = true;
                        for (let i = 0; i < word.length; i++) {
                            const r = row + dir[0] * i;
                            const c = col + dir[1] * i;
                            if (g[r][c] !== '' && g[r][c] !== word[i]) { canPlace = false; break; }
                        }

                        if (canPlace) {
                            const wordCells = [];
                            for (let i = 0; i < word.length; i++) {
                                const r = row + dir[0] * i;
                                const c = col + dir[1] * i;
                                g[r][c] = word[i];
                                wordCells.push(`${r}-${c}`);
                            }
                            coords[orig] = wordCells;
                            placed = true;
                        }
                    }
                    attempts++;
                }
                // if not placed, coords[orig] will be undefined — handled later
            });

            // Fill remaining cells
            for (let r = 0; r < size; r++) {
                for (let c = 0; c < size; c++) {
                    if (!g[r][c]) g[r][c] = alphabet[Math.floor(Math.random() * alphabet.length)];
                }
            }

            return { grid: g, wordCoords: coords };
        }, [data, size]);

        // Helper to find a matched word given a set of selected cells
        const findMatchedWord = (newSelected) => {
            if (!newSelected || newSelected.length === 0) return null;
            for (const word of selectedWords) {
                if (foundWords.includes(word) || surrenderedWords.includes(word)) continue;
                const coords = wordCoords[word];
                if (!coords) continue;
                const isMatch = newSelected.length > 0 &&
                    newSelected.every(c => coords.includes(c)) &&
                    coords.every(c => newSelected.includes(c) || foundCells.includes(c) || surrenderedCells.includes(c));
                if (isMatch) return word;
            }
            return null;
        };

        // Determine direction from two cells
        const getDirection = (startId, nextId) => {
            const [r1, c1] = startId.split('-').map(Number);
            const [r2, c2] = nextId.split('-').map(Number);
            const dr = r2 > r1 ? 1 : r2 < r1 ? -1 : 0;
            const dc = c2 > c1 ? 1 : c2 < c1 ? -1 : 0;
            return [dr, dc];
        };

        // Generate all cells in a straight line from start in given direction
        const getCellsInDirection = (startId, direction) => {
            const [r, c] = startId.split('-').map(Number);
            const [dr, dc] = direction;
            const cells = [];
            for (let i = 0; i < Math.max(size, data.length || 1); i++) {
                const nr = r + dr * i;
                const nc = c + dc * i;
                if (nr < 0 || nr >= size || nc < 0 || nc >= size) break;
                cells.push(`${nr}-${nc}`);
            }
            return cells;
        };

        // Click/tap toggle (kept for fallback)
        const handleCell = (r, c) => {
            const id = `${r}-${c}`;
            let newSelected = selectedCells.includes(id) ? selectedCells.filter(i => i !== id) : [...selectedCells, id];
            const matchedWord = findMatchedWord(newSelected);
            if (matchedWord) {
                setFoundWords(prev => [...prev, matchedWord]);
                setFoundCells(prev => [...new Set([...prev, ...wordCoords[matchedWord]])]);
                setSelectedCells([]);
                selectionRef.current = [];
            } else {
                setSelectedCells(newSelected);
                selectionRef.current = newSelected;
            }
        };

        // Drag selection handlers (pointer events)
        const startSelection = (id, e) => {
            e.preventDefault();
            startCellRef.current = id;
            directionRef.current = null;
            selectionRef.current = [id];
            setSelectedCells([id]);
            setIsSelecting(true);
            if (gridRef.current) {
                gridRef.current.setPointerCapture?.(e.pointerId);
            }
        };

        const onGridPointerMove = (e) => {
            if (!isSelecting || !gridRef.current) return;

            // Use elementFromPoint to find which cell is under the pointer
            const element = document.elementFromPoint(e.clientX, e.clientY);
            const cellId = element?.getAttribute?.('data-cell-id');

            if (!cellId) return;

            // On second cell, determine direction
            if (!directionRef.current && cellId !== startCellRef.current) {
                directionRef.current = getDirection(startCellRef.current, cellId);
            }

            // If we have a direction, only add cells on that line
            if (directionRef.current) {
                const allCellsInLine = getCellsInDirection(startCellRef.current, directionRef.current);
                selectionRef.current = allCellsInLine.slice(0, allCellsInLine.indexOf(cellId) + 1);
                setSelectedCells(selectionRef.current);
            }
        };

        useEffect(() => {
            const endSelection = () => {
                if (!isSelecting) return;
                setIsSelecting(false);
                const newSelected = selectionRef.current;
                const matchedWord = findMatchedWord(newSelected);
                if (matchedWord) {
                    setFoundWords(prev => [...prev, matchedWord]);
                    setFoundCells(prev => [...new Set([...prev, ...wordCoords[matchedWord]])]);
                }
                selectionRef.current = [];
                setSelectedCells([]);
                startCellRef.current = null;
                directionRef.current = null;
            };
            window.addEventListener('pointerup', endSelection);
            return () => window.removeEventListener('pointerup', endSelection);
        }, [isSelecting, foundWords, surrenderedWords, foundCells, surrenderedCells, wordCoords, data]);

        const handleSurrender = (word) => {
            if (foundWords.includes(word) || surrenderedWords.includes(word)) return;
            const coords = wordCoords[word];
            if (!coords) {
                showToast(`La palabra "${word}" no está colocada en la cuadrícula.`, "warning");
                return;
            }
            // Abrir modal de confirmación
            setSurrenderModal(word);
        };

        const confirmSurrender = () => {
            const word = surrenderModal;
            const coords = wordCoords[word];
            setSurrenderedWords(prev => [...prev, word]);
            setHintedWords(prev => [...prev, word]);
            setSurrenderedCells(prev => [...new Set([...prev, ...coords])]);
            setSelectedCells(prev => prev.filter(c => !coords.includes(c)));
            setSurrenderModal(null);
        };

        return (
            <>
                {finished && (
                    <div className="fixed inset-0 z-[500] bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in">
                        <div className="bg-white rounded-[2rem] p-8 max-w-md w-full shadow-2xl text-center">
                            <Trophy size={64} className="mx-auto text-yellow-500 mb-6 animate-bounce" />
                            <h2 className="text-3xl font-black text-slate-800 mb-2">¡Completado!</h2>
                            <p className="text-slate-500 font-medium mb-8">Descubriste todas las palabras.</p>
                            <div className="bg-indigo-50 border-4 border-indigo-100 rounded-3xl p-6 mb-8 inline-block shadow-inner">
                                <p className="text-sm font-black text-indigo-400 uppercase tracking-widest mb-1">PUNTUACIÓN</p>
                                <p className="text-5xl font-black text-indigo-600">{finalScore} <span className="text-lg text-indigo-300">/ {selectedWords.length}</span></p>
                            </div>
                            <button onClick={onExit} className="w-full py-4 bg-indigo-600 text-white rounded-xl font-bold hover:bg-indigo-700 transition shadow-md">Volver al Menú</button>
                        </div>
                    </div>
                )}

                {surrenderModal && (
                    <div className="fixed inset-0 z-[500] bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in">
                        <div className="bg-white rounded-[2rem] p-8 max-w-md w-full shadow-2xl text-center">
                            <div className="bg-orange-100 w-16 h-16 rounded-full flex items-center justify-center text-orange-600 mx-auto mb-6">
                                <Eye size={32} />
                            </div>
                            <h3 className="text-2xl font-black text-slate-800 mb-2">Mostrar Palabra</h3>
                            <p className="text-slate-500 font-medium mb-6">¿Deseas rendirte y revelar:</p>
                            <div className="bg-indigo-50 border-2 border-indigo-200 rounded-xl p-4 mb-8">
                                <p className="text-xl font-black text-indigo-600">{surrenderModal}</p>
                            </div>
                            <div className="flex gap-3">
                                <button onClick={() => setSurrenderModal(null)} className="flex-1 py-3 bg-slate-100 text-slate-600 rounded-xl font-bold hover:bg-slate-200 transition">Cancelar</button>
                                <button onClick={confirmSurrender} className="flex-1 py-3 bg-orange-500 text-white rounded-xl font-bold hover:bg-orange-600 transition">Mostrar</button>
                            </div>
                        </div>
                    </div>
                )}

                <div className="max-w-5xl mx-auto flex flex-col md:flex-row gap-10 min-h-[500px]">
                    <div
                        ref={gridRef}
                        className="bg-white p-6 rounded-[3rem] shadow-xl flex flex-col justify-center border border-slate-100 select-none"
                        style={{ touchAction: 'none' }}
                        onPointerMove={onGridPointerMove}>
                        {grid.map((row, r) => (
                            <div key={r} className="flex gap-1 justify-center mb-1">
                                {row.map((char, c) => {
                                    const id = `${r}-${c}`;
                                    const isFound = foundCells.includes(id);
                                    const isSurrendered = surrenderedCells.includes(id);
                                    const isSelected = selectedCells.includes(id);

                                    let cellStyle = "bg-slate-50 text-slate-600 hover:bg-slate-200";
                                    if (isSurrendered) cellStyle = "bg-red-500 text-white shadow-md";
                                    else if (isFound) cellStyle = "bg-green-500 text-white shadow-md";

                                    if (isSelected) {
                                        if (isFound || isSurrendered) cellStyle += " ring-4 ring-indigo-500 opacity-90";
                                        else cellStyle = "bg-indigo-500 text-white";
                                    }

                                    return (
                                        <div key={id}
                                            data-cell-id={id}
                                            onPointerDown={(e) => { if (e.button === 0) startSelection(id, e); }}
                                            onClick={() => { if (!isSelecting) handleCell(r, c); }}
                                            className={`w-6 h-6 md:w-8 md:h-8 flex items-center justify-center rounded-lg text-[10px] md:text-sm font-black cursor-pointer transition-all ${cellStyle}`}>
                                            {char}
                                        </div>
                                    );
                                })}
                            </div>
                        ))}
                    </div>
                    <div className="flex-1 grid grid-cols-2 gap-2 content-start">
                        {selectedWords.map(w => {
                            const found = foundWords.includes(w);
                            const surr = surrenderedWords.includes(w);
                            return (
                                <div key={w} className={`p-4 rounded-2xl font-black text-xs flex justify-between items-center transition-all ${found ? 'bg-green-100 text-green-700 scale-95 opacity-60' : surr ? 'bg-red-100 text-red-700 scale-95 opacity-60' : 'bg-white border border-slate-100 text-slate-600 shadow-sm'}`}>
                                    {w}
                                    {found && <Check size={14} />}
                                    {surr && <XCircle size={14} />}
                                    {!found && !surr && <Eye size={14} className="cursor-pointer hover:text-indigo-600 transition-colors" onClick={() => handleSurrender(w)} />}
                                </div>
                            );
                        })}
                    </div>
                </div>
            </>
        );
    };

    // --- CRIPTOGRAMA ---
    const CryptogramGame = ({ data }) => {
        if (!Array.isArray(data) || data.length === 0) {
            return <GameErrorView onExit={() => setActiveGame(null)} message="No hay definiciones suficientes para el criptograma." />;
        }
        const removeAccents = (str) => {
            if (!str) return "";
            return str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z]/g, '').toUpperCase();
        };

        const shuffledData = useMemo(() => [...data].sort(() => Math.random() - 0.5).slice(0, 5), [data]);

        const [answers, setAnswers] = useState(shuffledData.map((item) => new Array(removeAccents(item.answer).length).fill(' ').join('')));
        const [hintedPositions, setHintedPositions] = useState(shuffledData.map(() => []));
        const [hintsUsed, setHintsUsed] = useState(shuffledData.map(() => 0));
        const [finished, setFinished] = useState(false);
        const [finalScore, setFinalScore] = useState(0);

        const checkWin = (n) => {
            const allSolved = n.every((ans, i) => ans.trim() === removeAccents(shuffledData[i].answer));
            if (allSolved) {
                let total = 0;
                for (let i = 0; i < n.length; i++) {
                    const ansLen = removeAccents(shuffledData[i].answer).length;
                    const usedHints = Math.min(hintsUsed[i] || 0, ansLen);
                    const perHintPenalty = Math.max(1, Math.ceil(10 / ansLen));
                    let pts = 10 - (usedHints * perHintPenalty);
                    if (pts < 0) pts = 0;
                    total += pts;
                }
                setFinalScore(total);
                setFinished(true);
            }
        };

        const handleInp = (i, val) => {
            const cleanAnswer = removeAccents(shuffledData[i].answer);
            const n = [...answers];
            n[i] = val; // We already sanitized it per char
            setAnswers(n);

            if (!n[i].includes(' ')) {
                if (n[i] !== cleanAnswer) {
                    setTimeout(() => {
                        setAnswers(prev => {
                            const reset = [...prev];
                            let builtStr = "";
                            for (let j = 0; j < cleanAnswer.length; j++) {
                                builtStr += hintedPositions[i].includes(j) ? cleanAnswer[j] : " ";
                            }
                            reset[i] = builtStr;
                            return reset;
                        });
                        const firstEmpty = document.querySelector(`.cryptogram-word-${i} input:not([disabled])`);
                        if (firstEmpty) firstEmpty.focus();
                    }, 500);
                } else {
                    checkWin(n);
                }
            } else {
                checkWin(n);
            }
        };

        const hint = (i) => {
            const cleanAnswer = removeAccents(shuffledData[i].answer);
            const current = answers[i].split('');
            const target = cleanAnswer.split('');

            const wrongIndices = [];
            for (let j = 0; j < target.length; j++) {
                if (current[j] !== target[j] && !hintedPositions[i].includes(j)) wrongIndices.push(j);
            }
            if (wrongIndices.length === 0) return;

            const randIndex = wrongIndices[Math.floor(Math.random() * wrongIndices.length)];

            let newHinted = [...hintedPositions];
            newHinted[i].push(randIndex);
            setHintedPositions(newHinted);

            let newHintsUsed = [...hintsUsed];
            newHintsUsed[i] += 1;
            setHintsUsed(newHintsUsed);

            let newStr = new Array(target.length).fill(' ');
            for (let j = 0; j < target.length; j++) {
                if (current[j] === target[j] || newHinted[i].includes(j)) newStr[j] = target[j];
                else newStr[j] = current[j] && current[j] !== ' ' ? current[j] : ' ';
            }

            handleInp(i, newStr.join(''));
        };

        if (finished) return (
            <div className="max-w-3xl mx-auto bg-white p-12 rounded-[4rem] shadow-xl text-center">
                <Trophy size={64} className="mx-auto text-yellow-500 mb-6" />
                <h2 className="text-4xl font-black text-slate-800 mb-2">¡Completado!</h2>
                <p className="text-xl font-medium text-slate-500 mb-8">Resolviste todos los criptogramas.</p>
                <div className="bg-indigo-50 border-4 border-indigo-100 rounded-3xl p-8 mb-8 inline-block shadow-inner">
                    <p className="text-sm font-black text-indigo-400 uppercase tracking-widest mb-2">PUNTUACIÓN FINAL</p>
                    <p className="text-6xl font-black text-indigo-600">{finalScore} <span className="text-2xl text-indigo-300">/ {shuffledData.length * 10}</span></p>
                </div>
            </div>
        );

        return (
            <div className="max-w-3xl mx-auto space-y-4 min-h-[500px]">
                {shuffledData.map((item, i) => {
                    const cleanAnswer = removeAccents(item.answer);
                    const isSolved = answers[i].trim() === cleanAnswer;
                    return (
                        <div key={i} className="bg-white p-6 md:p-8 rounded-[2rem] shadow-sm border border-slate-100 relative">
                            <div className="flex justify-between items-center mb-6">
                                <p className="text-sm font-bold text-slate-600 italic leading-relaxed pr-4">"{item.clue}"</p>
                                <div className="flex gap-2">
                                    <button disabled={isSolved} onClick={() => hint(i)} className={`p-2 rounded-full border border-slate-100 transition-colors ${isSolved ? 'opacity-0' : 'text-yellow-500 hover:bg-yellow-50 bg-white shadow-sm'}`}><Lightbulb size={20} /></button>
                                    <button disabled={isSolved} onClick={() => {
                                        let resetStr = "";
                                        for (let j = 0; j < cleanAnswer.length; j++) {
                                            resetStr += hintedPositions[i].includes(j) ? cleanAnswer[j] : " ";
                                        }
                                        handleInp(i, resetStr);
                                    }} className={`p-2 rounded-full border border-slate-100 transition-colors ${isSolved ? 'opacity-0' : 'text-slate-400 hover:text-red-500 hover:bg-red-50 bg-white shadow-sm'}`}><Eraser size={20} /></button>
                                </div>
                            </div>
                            <div className={`flex flex-wrap gap-1.5 cryptogram-word-${i}`}>
                                {cleanAnswer.split('').map((char, j) => {
                                    const isHinted = hintedPositions[i].includes(j);
                                    let cellColor = 'border-slate-200 focus:border-indigo-500 focus:bg-indigo-50 text-slate-800';
                                    if (isHinted) cellColor = 'border-yellow-400 text-yellow-600 bg-yellow-50 opacity-100 font-extrabold';
                                    else if (isSolved) cellColor = 'border-green-500 text-green-600 bg-green-50 rounded-t-md opacity-100 font-extrabold';

                                    return (
                                        <input key={j} maxLength={1} value={answers[i][j] !== ' ' ? answers[i][j] : ""} disabled={isSolved || isHinted}
                                            onKeyDown={(e) => {
                                                if (e.key === 'Backspace') {
                                                    if (!e.target.value) {
                                                        let prev = e.target.previousElementSibling;
                                                        while (prev && prev.tagName === 'INPUT' && prev.disabled) {
                                                            prev = prev.previousElementSibling;
                                                        }
                                                        if (prev && prev.tagName === 'INPUT') {
                                                            prev.focus();
                                                        }
                                                        e.preventDefault();
                                                    }
                                                }
                                            }}
                                            onChange={(e) => {
                                                const cur = answers[i].split('');
                                                cur[j] = removeAccents(e.target.value) || ' ';
                                                handleInp(i, cur.join(''));
                                                if (e.target.value) {
                                                    let next = e.target.nextElementSibling;
                                                    while (next && next.tagName === 'INPUT' && next.disabled) {
                                                        next = next.nextElementSibling;
                                                    }
                                                    if (next && next.tagName === 'INPUT') next.focus();
                                                }
                                            }}
                                            className={`w-9 h-11 border-b-4 text-center font-black transition-all outline-none text-lg bg-slate-50 ${cellColor}`} />
                                    );
                                })}
                                {isSolved && <CheckCircle2 className="text-green-500 ml-2 animate-bounce flex-shrink-0 mt-2" />}
                            </div>
                        </div>
                    )
                })}
            </div>
        );
    };

    // --- MAPA MENTAL ---
    const MindMapGame = ({ data }) => {
        const [expandedKey, setExpandedKey] = useState(null); // formato "nodeIndex-detailIndex"

        if (!data || !data.nodes || !Array.isArray(data.nodes) || data.nodes.length === 0) {
            return <GameErrorView onExit={() => setActiveGame(null)} message="No se pudo generar el mapa mental para este tema." />;
        }

        const handleToggle = (key) => {
            setExpandedKey(expandedKey === key ? null : key);
        };

        return (
            <div className="max-w-5xl mx-auto p-4 mb-20">
                <div className="flex flex-col items-center">
                    <div className="bg-slate-900 text-white p-10 md:p-14 rounded-[3rem] md:rounded-[5rem] shadow-2xl mb-16 border-4 border-indigo-500 text-center relative w-full md:w-auto">
                        <div className="absolute -top-6 left-1/2 -translate-x-1/2 bg-indigo-500 px-6 py-2 rounded-full text-[10px] font-black uppercase shadow-lg tracking-widest whitespace-nowrap">Eje Central</div>
                        <h2 className="text-3xl md:text-5xl font-black uppercase tracking-tighter leading-tight">{data.central}</h2>
                    </div>
                    
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-8 w-full relative">
                        {data.nodes.map((node, i) => (
                            <div key={i} className="flex flex-col gap-6">
                                <div className="bg-indigo-600 text-white p-6 rounded-[2.5rem] font-black text-center shadow-lg uppercase text-sm border-2 border-white sticky top-24 z-10">{node.idea}</div>
                                <div className="space-y-4">
                                    {node.details.map((d, j) => {
                                        const key = `${i}-${j}`;
                                        const isExpanded = expandedKey === key;
                                        const isObject = typeof d === 'object';
                                        const title = isObject ? d.title : d;
                                        const info = isObject ? d.info : null;

                                        return (
                                            <div 
                                                key={j} 
                                                onClick={() => info && handleToggle(key)}
                                                className={`bg-white rounded-3xl border-l-[10px] transition-all duration-300 shadow-sm overflow-hidden group
                                                    ${isExpanded ? 'border-indigo-600 p-6 -translate-y-1 shadow-xl ring-2 ring-indigo-500/10' : 'border-indigo-200 p-4 hover:translate-x-1 hover:border-indigo-400 cursor-pointer'}
                                                `}
                                            >
                                                <div className="flex justify-between items-center gap-3">
                                                    <span className={`text-[12px] font-black uppercase tracking-tight leading-tight ${isExpanded ? 'text-indigo-600' : 'text-slate-600'}`}>
                                                        {title}
                                                    </span>
                                                    {info && (
                                                        <div className={`transition-transform duration-500 ${isExpanded ? 'rotate-180 text-indigo-600' : 'text-slate-300 group-hover:text-indigo-400'}`}>
                                                            <ChevronDown size={18} />
                                                        </div>
                                                    )}
                                                </div>
                                                
                                                {isExpanded && info && (
                                                    <div className="mt-4 pt-4 border-t border-slate-50 animate-in fade-in slide-in-from-top-3 duration-500">
                                                        <p className="text-[13px] font-bold text-slate-500 leading-relaxed italic mb-5">
                                                            {info}
                                                        </p>
                                                        <button 
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                openInAppSearch(title);
                                                            }}
                                                            className="w-full flex items-center justify-center gap-2 text-[10px] font-black uppercase tracking-widest text-white bg-indigo-600 px-4 py-3 rounded-2xl hover:bg-indigo-700 transition-all shadow-md active:scale-95"
                                                        >
                                                            <Globe size={14} /> Investigar en la red
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        );
    };

    // --- RESUMEN (Vista dedicada) ---
    const ResumenGame = ({ summary }) => {
        if (!summary || typeof summary !== 'string' || summary.length < 10) {
            return <GameErrorView onExit={() => setActiveGame(null)} message="El resumen educativo no está disponible para esta sesión." />;
        }

        const formatSummary = (text) => {
            // Si la IA fue obediente y envió saltos de línea, los respetamos.
            if (text.includes('\n')) {
                return text.split('\n').filter(p => p.trim() !== '').map((p, i) => (
                    <p key={i} className="mb-6">{p.trim()}</p>
                ));
            }

            // Si envió un bloque sólido, lo separamos lógicamente cada 3 oraciones.
            const sentences = text.match(/[^.!?]+[.!?]+/g) || [text];
            const paragraphs = [];
            let currentParagraph = "";

            sentences.forEach((sentence, index) => {
                currentParagraph += sentence.trim() + " ";
                if ((index + 1) % 3 === 0 || index === sentences.length - 1) {
                    paragraphs.push(currentParagraph.trim());
                    currentParagraph = "";
                }
            });

            return paragraphs.map((p, i) => (
                <p key={i} className="mb-6">{p}</p>
            ));
        };

        return (
            <div className="max-w-3xl mx-auto bg-white p-12 rounded-[2rem] shadow-xl min-h-[500px]">
                <div className="mb-6 flex items-center gap-4">
                    <div className="bg-indigo-600 p-3 rounded-lg text-white"><FileText size={28} /></div>
                    <h2 className="text-2xl font-black text-slate-800">Resumen de la Sesión</h2>
                </div>
                <div className="prose max-w-none text-slate-700 leading-relaxed text-lg">
                    {formatSummary(summary)}
                </div>
            </div>
        );
    };

    return (
        <div className="min-h-screen w-full max-w-[100vw] overflow-x-hidden bg-slate-50 p-4 font-sans selection:bg-indigo-100 selection:text-indigo-900 flex flex-col items-center relative">
            <header className="w-full max-w-5xl flex justify-between items-center mb-6 sticky top-0 z-[100] bg-slate-50/95 backdrop-blur-md pb-4 pt-4 border-b border-slate-200/50 shadow-[0_10px_30px_-15px_rgba(0,0,0,0.05)]">
                <div className="flex items-center gap-4 cursor-pointer group" onClick={resetAll}>
                    <div className="bg-[#8A63FF] p-3 rounded-[1.2rem] text-white shadow-md group-hover:scale-105 transition-transform"><Brain size={36} /></div>
                    <div>
                        <h1 className="text-3xl font-black tracking-tight text-slate-800">EduPlay AI <span className="text-[#8A63FF]">Pro</span></h1>
                        <p className="text-sm font-medium text-slate-500">Transforma cualquier fuente en aprendizaje.</p>
                    </div>
                </div>

                <div className="flex items-center gap-3">
                    {activeGame && (
                        <button
                            onClick={() => setActiveGame(null)}
                            className="p-3 bg-indigo-50 rounded-full shadow-sm text-indigo-400 active:bg-indigo-100 transition-all border border-indigo-100"
                            title="Volver al menú de juegos">
                            <ChevronLeft size={20} />
                        </button>
                    )}
                    {gameData && !activeGame && (
                        <button
                            onClick={resetAll}
                            className="p-3 bg-red-50 rounded-full shadow-sm text-red-400 active:bg-red-100 transition-all border border-red-100"
                            title="Cerrar sesión">
                            <ChevronsLeft size={20} />
                        </button>
                    )}
                </div>
                {!gameData && !activeGame && !loading && (
                    <button onClick={() => setViewLibrary(!viewLibrary)} className={`flex items-center gap-2 px-4 py-2 font-black text-xs uppercase tracking-wider rounded-xl transition-all shadow-sm border ${viewLibrary ? 'bg-indigo-600 text-white border-indigo-700' : 'bg-white text-indigo-600 border-indigo-100 hover:bg-indigo-50'}`}>
                        {viewLibrary ? <><ChevronLeft size={16} /> Volver</> : <><Library size={16} /> Mis Sesiones ({savedSessions.length})</>}
                    </button>
                )}
            </header>

            <main className="w-full max-w-5xl">
                {aiWarning && (
                    <div className="bg-yellow-50 border-l-4 border-yellow-400 p-4 mb-6 rounded-r-xl animate-in slide-in-from-top-2">
                        <div className="flex items-center gap-3">
                            <Info className="text-yellow-600" size={20} />
                            <p className="text-sm font-bold text-yellow-800">{aiWarning}</p>
                            <button onClick={() => setAiWarning(null)} className="ml-auto text-yellow-500 hover:text-yellow-700"><XCircle size={18} /></button>
                        </div>
                    </div>
                )}
                {duplicateWarning && (
                    <div className="fixed inset-0 z-[200] bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in">
                        <div className="bg-white rounded-[2rem] p-8 max-w-md w-full shadow-2xl text-center">
                            <div className="bg-yellow-100 w-16 h-16 rounded-full flex items-center justify-center text-yellow-600 mx-auto mb-6">
                                <BookCopy size={32} />
                            </div>
                            <h3 className="text-2xl font-black text-slate-800 mb-2">
                                {duplicateWarning.type === 'exact' ? 'Tema Existente' : 'Tema muy Similar'}
                            </h3>
                            <p className="text-slate-500 font-medium mb-8 leading-relaxed text-left px-2">
                                {duplicateWarning.type === 'exact' 
                                    ? <>Ya tienes una sesión sobre "<span className="font-bold text-slate-700">{duplicateWarning.session.title}</span>" en tu biblioteca.</>
                                    : <>He detectado que ya tienes una sesión muy parecida llamada "<span className="font-bold text-slate-700">{duplicateWarning.session.title}</span>".</>
                                }
                                <br /><br />
                                <span className="text-sm text-orange-600 font-bold italic">💡 Nota: Generar este tema de nuevo consumirá créditos de tu límite diario de IA. Te recomendamos revisar la sesión que ya tienes para ahorrar recursos.</span>
                            </p>
                            <div className="flex flex-col gap-3">
                                <button onClick={() => {
                                    setGameData(duplicateWarning.session.data);
                                    setDuplicateWarning(null);
                                    setViewLibrary(false);
                                }} className="w-full py-4 bg-indigo-600 text-white rounded-xl font-bold hover:bg-indigo-700 transition shadow-md">Cargar sesión guardada (Recomendado)</button>
                                <button onClick={() => confirmGeneration(true)} className="w-full py-4 bg-slate-100 text-slate-600 rounded-xl font-bold hover:bg-slate-200 transition">Generar nuevos ejercicios de todos modos</button>
                                <button onClick={() => setDuplicateWarning(null)} className="w-full py-2 text-slate-400 font-bold hover:text-slate-600">Cancelar</button>
                            </div>
                        </div>
                    </div>
                )}

                {vagueConfirm && (
                    <div className="fixed inset-0 z-[200] bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in">
                        <div className="bg-white rounded-[2rem] p-8 max-w-md w-full shadow-2xl text-center">
                            <div className="bg-orange-100 w-16 h-16 rounded-full flex items-center justify-center text-orange-600 mx-auto mb-6">
                                <Info size={32} />
                            </div>
                            <h3 className="text-2xl font-black text-slate-800 mb-2">Tema muy vago</h3>
                            <p className="text-slate-500 font-medium mb-1 italic text-sm">Motivo: {vagueConfirm.reason}</p>
                            <p className="text-slate-600 font-bold mb-8">La IA indica que este tema es muy corto. ¿Deseas intentar generar los juegos de todos modos?</p>
                            <div className="flex flex-col gap-3">
                                <button onClick={() => confirmGeneration(true, true)} className="w-full py-4 bg-orange-500 text-white rounded-xl font-bold hover:bg-orange-600 transition">Generar de todos modos</button>
                                <button onClick={() => setVagueConfirm(null)} className="w-full py-4 bg-slate-100 text-slate-600 rounded-xl font-bold hover:bg-slate-200 transition">Cancelar y mejorar tema</button>
                            </div>
                        </div>
                    </div>
                )}

                {showSettings && (
                    <div className="fixed inset-0 z-[300] bg-slate-900/40 backdrop-blur-md flex items-center justify-center p-4 animate-in zoom-in duration-300">
                        <div className="bg-white rounded-[3rem] p-8 md:p-12 max-w-lg w-full shadow-2xl relative overflow-hidden">
                            <div className="absolute top-0 right-0 p-8">
                                <button onClick={() => setShowSettings(false)} className="text-slate-300 hover:text-slate-800 transition-colors"><XCircle size={32} /></button>
                            </div>

                            <div className="flex items-center gap-4 mb-8">
                                <div className="bg-indigo-600 p-4 rounded-3xl text-white shadow-lg"><Settings size={32} className="animate-spin-slow" /></div>
                                <h3 className="text-3xl font-black text-slate-800 tracking-tight">Configuración IA</h3>
                            </div>

                            <p className="text-slate-500 font-bold mb-8 leading-relaxed">
                                Para una experiencia <span className="text-green-600 font-black">ilimitada y gratuita</span>, te recomendamos usar tu propia Clave de API de Gemini.
                                <span className="block text-[11px] mt-3 text-slate-600 font-medium">
                                    ✓ Sin costo<br />
                                    ✓ Versión gratuita con límite diario<br />
                                    ✓ Te avisaremos cuando llegues al límite<br />
                                    ✓ Podrás seguir usándola gratis al día siguiente
                                </span>
                            </p>

                            <div className="bg-slate-50 p-6 rounded-3xl mb-8 border border-slate-100">
                                <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-3">Tu API Key de Google Gemini</label>
                                <input
                                    type="password"
                                    value={userApiKey}
                                    onChange={(e) => setUserApiKey(e.target.value)}
                                    placeholder="AIzaSy..."
                                    className="w-full bg-white border-2 border-slate-100 p-4 rounded-xl outline-none focus:border-indigo-400 transition-all font-mono text-sm"
                                />
                            </div>

                            <div className="space-y-4 mb-10">
                                <h4 className="font-black text-sm text-slate-800 flex items-center gap-2">
                                    <div className="w-6 h-6 bg-slate-100 rounded-full flex items-center justify-center text-[10px]">1</div>
                                    ¿Cómo obtener una clave gratis?
                                </h4>
                                <ul className="text-xs font-bold text-slate-400 space-y-3 pl-8">
                                    <li className="flex items-center justify-between">
                                        <span>Entra en Google AI Studio</span>
                                        <a href="https://aistudio.google.com/app/apikey" target="_blank" className="text-indigo-600 underline">Ir ahora</a>
                                    </li>
                                    <li>Pulsa en "Create API Key"</li>
                                    <li>Copia la clave generada y pégala arriba</li>
                                </ul>
                            </div>

                            <button onClick={() => handleSaveApiKey(userApiKey)} className="w-full py-5 bg-indigo-600 text-white rounded-[1.5rem] font-black shadow-xl hover:bg-indigo-700 hover:-translate-y-1 active:translate-y-0 transition-all">Guardar Configuración</button>
                        </div>
                    </div>
                )}

                {showLimitModal && (
                    <div className="fixed inset-0 z-[400] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in">
                        <div className="bg-white rounded-[2.5rem] p-8 max-w-md w-full shadow-2xl text-center">
                            <div className="bg-orange-100 w-20 h-20 rounded-full flex items-center justify-center text-orange-600 mx-auto mb-8 animate-bounce">
                                <Zap size={40} />
                            </div>
                            <h3 className="text-3xl font-black text-slate-800 mb-4">¡Límite alcanzado!</h3>
                            <p className="text-slate-500 font-bold mb-8 leading-relaxed">
                                Has agotado tus 5 sesiones de cortesía diaria. Ingresa tu propia API Key para seguir aprendiendo sin límites de forma gratuita.
                            </p>

                            <div className="flex flex-col gap-4">
                                <button onClick={() => { setShowLimitModal(false); setShowSettings(true); }} className="w-full py-5 bg-indigo-600 text-white rounded-2xl font-black shadow-lg hover:bg-indigo-700 transition">Configurar mi API Key</button>
                                <button onClick={() => setShowLimitModal(false)} className="w-full py-3 text-slate-400 font-bold hover:text-slate-600">Más tarde</button>

                                {!showBypassInput ? (
                                    <button onClick={() => setShowBypassInput(true)} className="mt-4 text-[10px] font-black text-slate-200 uppercase tracking-widest hover:text-indigo-500 transition-colors">Soy Administrador</button>
                                ) : (
                                    <div className="mt-4 p-4 bg-slate-50 rounded-2xl border border-slate-100 flex gap-2">
                                        <input
                                            type="password"
                                            placeholder="Contraseña..."
                                            value={bypassPass}
                                            onChange={(e) => setBypassPass(e.target.value)}
                                            className="flex-1 bg-white border border-slate-200 p-2 rounded-xl text-sm outline-none"
                                        />
                                        <button onClick={handleBypass} className="bg-slate-800 text-white px-4 py-2 rounded-xl font-bold text-xs">OK</button>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                )}

                {quotaExceededModal && (
                    <div className="fixed inset-0 z-[400] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in">
                        <div className="bg-white rounded-[2.5rem] p-8 max-w-md w-full shadow-2xl text-center">
                            <div className="bg-red-100 w-20 h-20 rounded-full flex items-center justify-center text-red-600 mx-auto mb-8">
                                <AlertCircle size={40} />
                            </div>
                            <h3 className="text-3xl font-black text-slate-800 mb-2">Cuota Excedida</h3>
                            <p className="text-sm font-bold text-slate-400 mb-6 uppercase tracking-widest">Tu clave de API alcanzó el límite diario</p>

                            <div className="bg-red-50 border-2 border-red-100 rounded-2xl p-6 mb-8 text-left">
                                <p className="text-slate-700 font-bold text-sm leading-relaxed">
                                    Tu API Key de Google ha alcanzado el límite de cuota para hoy.
                                </p>
                                <div className="mt-4 space-y-2 text-xs font-bold text-slate-600">
                                    <p>✓ Se reiniciará automáticamente a las 00:00 UTC</p>
                                    <p>✓ Prueba mañana para continuar sin inconvenientes</p>
                                </div>
                            </div>

                            <div className="space-y-3">
                                <p className="text-slate-500 font-bold text-sm">¿Qué puedo hacer ahora?</p>
                                <button onClick={() => {
                                    setQuotaExceededModal(false);
                                    setShowSettings(true);
                                }} className="w-full py-4 bg-indigo-600 text-white rounded-2xl font-black shadow-lg hover:bg-indigo-700 transition">
                                    Usar otra clave API
                                </button>
                                <button onClick={() => setQuotaExceededModal(false)} className="w-full py-3 text-slate-400 font-bold hover:text-slate-600">
                                    Entendido
                                </button>
                            </div>

                            <p className="text-[11px] text-slate-400 mt-6 font-medium">
                                💡 Consejo: Revisa tu plan en Google AI Studio para conocer tu límite específico
                            </p>
                        </div>
                    </div>
                )}

                {toast && (
                    <div className="fixed bottom-6 right-6 z-[999] pointer-events-auto">
                        <div className={`max-w-xs w-auto px-4 py-3 rounded-xl shadow-lg text-white ${toast.type === 'success' ? 'bg-green-600' : toast.type === 'error' ? 'bg-red-600' : toast.type === 'warning' ? 'bg-orange-500' : 'bg-indigo-600'}`}>
                            <div className="text-sm font-bold leading-tight">{toast.message}</div>
                        </div>
                    </div>
                )}

                {renameModal !== null && (
                    <div className="fixed inset-0 z-[350] bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in">
                        <div className="bg-white rounded-[2rem] p-8 max-w-md w-full shadow-2xl">
                            <h3 className="text-2xl font-black text-slate-800 mb-6">Renombrar Sesión</h3>
                            <input
                                type="text"
                                value={renameValue}
                                onChange={(e) => setRenameValue(e.target.value)}
                                className="w-full p-4 border-2 border-slate-100 rounded-xl font-bold text-slate-800 outline-none focus:border-indigo-400 focus:bg-indigo-50 transition-all mb-6"
                                placeholder="Nuevo nombre..."
                                autoFocus
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                        handleRenameConfirm();
                                    } else if (e.key === 'Escape') {
                                        setRenameModal(null);
                                    }
                                }}
                            />
                            <div className="flex gap-3">
                                <button onClick={() => setRenameModal(null)} className="flex-1 py-3 bg-slate-100 text-slate-600 rounded-xl font-bold hover:bg-slate-200 transition">Cancelar</button>
                                <button onClick={async () => {
                                    if (renameValue.trim()) {
                                        const copy = [...savedSessions];
                                        copy[renameModal].title = renameValue.trim();
                                        setSavedSessions(copy);
                                        await Preferences.set({ key: 'eduplay_sessions', value: JSON.stringify(copy) });
                                    }
                                    setRenameModal(null);
                                }} className="flex-1 py-3 bg-indigo-600 text-white rounded-xl font-bold hover:bg-indigo-700 transition">Guardar</button>
                            </div>
                        </div>
                    </div>
                )}

                {deleteModal !== null && (
                    <div className="fixed inset-0 z-[350] bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in">
                        <div className="bg-white rounded-[2rem] p-8 max-w-md w-full shadow-2xl text-center">
                            <div className="bg-red-100 w-16 h-16 rounded-full flex items-center justify-center text-red-600 mx-auto mb-6">
                                <Trash2 size={32} />
                            </div>
                            <h3 className="text-2xl font-black text-slate-800 mb-2">¿Borrar sesión?</h3>
                            <p className="text-slate-500 font-medium mb-8">Esta acción no se puede deshacer.</p>
                            <div className="flex gap-3">
                                <button onClick={() => setDeleteModal(null)} className="flex-1 py-3 bg-slate-100 text-slate-600 rounded-xl font-bold hover:bg-slate-200 transition">Cancelar</button>
                                <button onClick={async () => {
                                    const updated = savedSessions.filter(s => s.id !== deleteModal);
                                    setSavedSessions(updated);
                                    await Preferences.set({ key: 'eduplay_sessions', value: JSON.stringify(updated) });
                                    if (updated.length === 0) setViewLibrary(false);
                                    setDeleteModal(null);
                                }} className="flex-1 py-3 bg-red-600 text-white rounded-xl font-bold hover:bg-red-700 transition">Borrar</button>
                            </div>
                        </div>
                    </div>
                )}

                {showLogoutConfirm && (
                    <div className="fixed inset-0 z-[350] bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in">
                        <div className="bg-white rounded-[2rem] p-8 max-w-md w-full shadow-2xl text-center">
                            <div className="bg-orange-100 w-16 h-16 rounded-full flex items-center justify-center text-orange-600 mx-auto mb-6">
                                <AlertCircle size={32} />
                            </div>
                            <h3 className="text-2xl font-black text-slate-800 mb-2">¿Cerrar sesión?</h3>
                            <div className="text-sm font-bold text-slate-500 mb-8 space-y-2 bg-slate-50 p-4 rounded-2xl border border-slate-100">
                                <p>Las sesiones dejarán de sincronizarse en la nube si te desconectas.</p>
                                <p className="text-indigo-500">Al iniciar sesión nuevamente, se sincronizarán todas las que estén pendientes.</p>
                            </div>
                            <div className="flex gap-3">
                                <button onClick={() => setShowLogoutConfirm(false)} className="flex-1 py-3 bg-slate-100 text-slate-600 rounded-xl font-bold hover:bg-slate-200 transition">Cancelar</button>
                                <button onClick={() => { handleLogout(); setShowLogoutConfirm(false); }} className="flex-1 py-3 bg-red-600 text-white rounded-xl font-bold hover:bg-red-700 transition shadow-md">Desconectar</button>
                            </div>
                        </div>
                    </div>
                )}

                {viewLibrary && !gameData && !loading && (
                    <div className="animate-in fade-in slide-in-from-bottom-4 duration-500 w-full mb-10">
                        <div className="flex flex-col md:flex-row md:items-center justify-between mb-8 gap-4">
                            <div className="flex items-center gap-3">
                                <BookMarked size={28} className="text-indigo-600" />
                                <h2 className="text-3xl font-black text-slate-800 tracking-tight">Tu Biblioteca</h2>
                            </div>

                            {/* Cloud Sync Status / Login Button */}
                            <div className="bg-white p-2 pl-4 pr-3 border border-slate-200 rounded-2xl flex items-center gap-4 shadow-sm">
                                {user ? (
                                    <>
                                        <div className="flex items-center gap-3">
                                            {user.photoURL ? (
                                                <img src={user.photoURL} alt="Profile" className="w-8 h-8 rounded-full border border-indigo-100" />
                                            ) : (
                                                <div className="w-8 h-8 rounded-full bg-indigo-500 flex items-center justify-center text-white text-[10px] font-black uppercase">{user.displayName ? user.displayName.charAt(0) : 'U'}</div>
                                            )}
                                            <div className="flex flex-col">
                                                <span className="text-[10px] font-black uppercase text-slate-400 leading-tight">Respaldado como</span>
                                                <span className="text-xs font-bold text-slate-700 leading-tight truncate max-w-[120px]">{user.displayName || user.email}</span>
                                            </div>
                                        </div>
                                        <div className="h-6 w-px bg-slate-100 mx-1"></div>
                                        <button 
                                            onClick={() => setShowLogoutConfirm(true)} 
                                            className="px-3 py-1.5 text-[10px] font-black text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors cursor-pointer uppercase tracking-widest border border-transparent hover:border-red-100" 
                                            title="Cerrar Sesión"
                                        >
                                            Desconectar
                                        </button>
                                    </>
                                ) : (
                                    <>
                                        <div className="flex flex-col">
                                            <span className="text-[10px] font-black uppercase text-slate-400 leading-tight">¿Cambias de equipo?</span>
                                            <span className="text-xs font-bold text-slate-700 leading-tight">Respalda tus datos</span>
                                        </div>
                                        <button 
                                            onClick={loginWithGoogle} 
                                            className="px-4 py-2 bg-slate-900 text-white rounded-xl font-black text-[10px] uppercase tracking-widest hover:bg-indigo-600 transition-all flex items-center gap-2 shadow-md hover:shadow-indigo-200"
                                        >
                                            <Globe size={14} /> Conectar Google
                                        </button>
                                    </>
                                )}
                            </div>

                            <div className="flex items-center gap-2">
                                {isSyncing && (
                                    <div className="flex items-center gap-2 px-3 py-1.5 bg-amber-50 text-amber-600 rounded-full animate-pulse border border-amber-100 mr-2">
                                        <RefreshCw size={12} className="animate-spin" />
                                        <span className="text-[10px] font-black uppercase tracking-widest">Sincronizando...</span>
                                    </div>
                                )}
                                <input type="file" accept=".edu,.txt,.json,application/json,text/plain" onChange={handleImportSession} className="hidden" id="import-session" />
                                <label htmlFor="import-session" className="flex items-center gap-2 px-4 py-2 bg-indigo-50 text-indigo-600 rounded-xl font-black text-[10px] uppercase tracking-widest cursor-pointer hover:bg-indigo-100 transition-all border border-indigo-100">
                                    <Plus size={14} /> Importar Sesión
                                </label>
                            </div>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                            {savedSessions.map((session, i) => (
                                <div key={session.id}
                                    draggable={!activeGame}
                                    onDragStart={(e) => {
                                        setDraggedIndex(i);
                                        e.dataTransfer.setData('text/plain', i);
                                    }}
                                    onDragEnter={() => {
                                        if (draggedIndex === null || draggedIndex === i) return;
                                        const newSessions = [...savedSessions];
                                        const draggedItem = newSessions[draggedIndex];
                                        newSessions.splice(draggedIndex, 1);
                                        newSessions.splice(i, 0, draggedItem);
                                        setDraggedIndex(i);
                                        setSavedSessions(newSessions);
                                    }}
                                    onDragEnd={async () => {
                                        setDraggedIndex(null);
                                        await Preferences.set({ key: 'eduplay_sessions', value: JSON.stringify(savedSessions) });
                                    }}
                                    onDragOver={(e) => {
                                        e.preventDefault();
                                        e.dataTransfer.dropEffect = 'move';
                                    }}
                                    className={`bg-white p-6 rounded-[2rem] border transition-all duration-300 flex flex-col relative group cursor-grab active:cursor-grabbing ${draggedIndex === i ? 'opacity-20 border-indigo-400 scale-90 shadow-inner' : 'border-slate-100 shadow-sm hover:shadow-lg hover:-translate-y-1'}`}
                                    style={{ zIndex: draggedIndex === i ? 50 : 1 }}>

                                    <div className="absolute top-6 right-6 text-slate-300 group-hover:text-indigo-400 opacity-60 group-hover:opacity-100 transition-opacity">
                                        <GripVertical size={22} />
                                    </div>

                                    <div className="flex justify-between items-start mb-4 gap-2">
                                        <div className="flex-1 pr-6">
                                            <div className="flex items-center gap-2 mb-1">
                                                <span className="text-[10px] font-black uppercase tracking-widest text-indigo-400 bg-indigo-50 px-2 py-0.5 rounded-full">{session.date}</span>
                                                {user && (
                                                    <span className="ml-auto" title="Sincronizado en la nube">
                                                        <CheckCircle2 size={12} className="text-green-500" />
                                                    </span>
                                                )}
                                            </div>
                                            <h3 className="font-bold text-lg text-slate-800 leading-tight">
                                                {session.title}
                                                <button onClick={(e) => {
                                                    e.stopPropagation();
                                                    setRenameModal(i);
                                                    setRenameValue(session.title);
                                                }} className="inline-block ml-2 text-slate-300 hover:text-indigo-500"><Pencil size={14} /></button>
                                            </h3>
                                        </div>
                                    </div>
                                    <div className="flex gap-2 mt-auto pt-4 border-t border-slate-50">
                                        <button onClick={() => openSession(session)} className="flex-1 py-2.5 bg-indigo-50 hover:bg-indigo-600 hover:text-white text-indigo-600 rounded-xl font-bold text-sm transition-colors text-center">Estudiar</button>
                                        {/* Exportar Sesión como .edu a Descargas */}
                                        <button onClick={() => exportSession(session)} className="p-2.5 bg-slate-50 text-slate-400 hover:text-indigo-500 hover:bg-indigo-50 rounded-xl transition-colors" title="Descargar sesión como archivo .edu">
                                            <FileDown size={18} />
                                        </button>
                                        <button onClick={() => {
                                            setDeleteModal(session.id);
                                        }} className="p-2.5 px-4 bg-slate-50 text-slate-400 hover:bg-red-50 hover:text-red-500 rounded-xl transition-colors"><Trash2 size={18} /></button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {!viewLibrary && !gameData && !loading && (
                    <div className="bg-white p-6 md:p-10 rounded-[2rem] shadow-sm border border-slate-100/50 w-full mb-10">
                        {error && (
                            <div className="mb-8 p-6 bg-red-50 border-2 border-red-100 rounded-3xl flex items-center gap-4 text-red-600 animate-in shake duration-500">
                                <XCircle className="flex-shrink-0" size={28} />
                                <div className="flex-1">
                                    <p className="font-black text-sm uppercase tracking-wider">¡Ups! Algo salió mal</p>
                                    <p className="text-sm font-medium opacity-80">{error}</p>
                                </div>
                                <button onClick={() => setError(null)} className="p-2 hover:bg-red-100 rounded-full transition-colors"><Check size={20} /></button>
                            </div>
                        )}

                        <div className="flex flex-wrap md:flex-nowrap gap-2 mb-8 bg-slate-50 p-2 rounded-[1rem] w-full border border-slate-100">
                            {[
                                { id: 'topic', icon: <Search size={18} />, label: 'Tema' },
                                { id: 'text', icon: <FileText size={18} />, label: 'Texto' },
                                { id: 'link', icon: <Link size={18} />, label: 'Enlaces' },
                                { id: 'image', icon: <ImageIcon size={18} />, label: 'Foto/Imagen' }
                            ].map(item => {
                                const isActive = sourceType === item.id;
                                return (
                                    <button key={item.id} onClick={() => { setSourceType(item.id); setInputValue(""); }}
                                        className={`flex-1 py-3 px-4 rounded-xl font-bold transition-all flex items-center justify-center gap-2 text-sm ${isActive ? 'bg-white text-[#8A63FF] shadow-sm' : 'text-slate-500 hover:text-slate-700 hover:bg-slate-100/50'}`}>
                                        {isActive ? React.cloneElement(item.icon, { className: 'text-[#8A63FF]' }) : item.icon}
                                        <span>{item.label}</span>
                                    </button>
                                );
                            })}
                        </div>

                        <div className="mb-8 w-full">
                            {sourceType === 'topic' && (
                                <textarea className="w-full p-6 bg-slate-50 border-none min-h-[160px] outline-none font-medium text-slate-700 text-lg resize-none placeholder:text-slate-300 rounded-2xl"
                                    placeholder="Ej: Los planetas del sistema solar..."
                                    value={inputValue} onChange={(e) => setInputValue(e.target.value)} />
                            )}

                            {sourceType === 'text' && (
                                <div className="space-y-4">
                                    <div className="relative group w-full">
                                        <textarea className="w-full p-6 bg-slate-50 border-none min-h-[220px] outline-none font-medium text-slate-700 text-base resize-none placeholder:text-slate-300 rounded-2xl transition-all focus:bg-white focus:shadow-inner"
                                            placeholder="Pega tu texto aquí para generar los desafíos..."
                                            value={inputValue} onChange={(e) => setInputValue(e.target.value)} />

                                        {inputValue && (
                                            <div className="absolute bottom-4 right-4 flex gap-2">
                                                <button onClick={() => setInputValue("")} className="p-2 bg-white rounded-xl shadow-sm border border-slate-100 text-slate-400 hover:text-red-500 transition-all">
                                                    <Eraser size={14} />
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            )}

                            {sourceType === 'link' && (
                                <textarea className="w-full p-6 bg-slate-50 border-none min-h-[160px] outline-none font-medium text-slate-700 text-base resize-none placeholder:text-slate-300 rounded-2xl leading-relaxed"
                                    placeholder="Pega aquí los enlaces de las páginas web (uno por línea)...&#10;&#10;Ej: https://es.wikipedia.org/wiki/Sistema_Solar"
                                    value={inputValue} onChange={(e) => setInputValue(e.target.value)} />
                            )}

                            {sourceType === 'image' && (
                                <div className="border-2 border-dashed border-slate-200 bg-slate-50 rounded-2xl p-12 text-center hover:border-[#8A63FF]/30 hover:bg-[#8A63FF]/5 transition-all">
                                    <input type="file" multiple accept="image/*" onChange={handleImagesChange} className="hidden" id="img-upload" />
                                    <label htmlFor="img-upload" className="cursor-pointer flex flex-col items-center gap-4 w-full h-full">
                                        <div className="p-5 bg-white shadow-sm rounded-full text-[#8A63FF]"><ImageIcon size={32} /></div>
                                        <div>
                                            <p className="font-bold text-slate-700 text-lg mb-1">{imageFiles.length > 0 ? `${imageFiles.length} imágenes listas` : "Sube fotos de tus libros o esquemas"}</p>
                                            <p className="text-slate-400 text-sm font-medium">Formatos: JPG, PNG, WEBP</p>
                                        </div>
                                    </label>
                                </div>
                            )}
                        </div>

                        <button onClick={generateGames} disabled={loading || (sourceType !== 'image' && !inputValue.trim()) || (sourceType === 'image' && imageFiles.length === 0)}
                            className="w-full bg-[#A39EF8] hover:bg-[#918bf0] text-white py-5 rounded-2xl font-black text-xl flex items-center justify-center gap-3 active:scale-[0.98] transition-all shadow-md disabled:opacity-50 disabled:cursor-not-allowed">
                            {loading ? <RefreshCw className="animate-spin" /> : <Send size={24} />} ¡Generar Desafíos!
                        </button>
                    </div>
                )}

                {loading && (
                    <div className="py-24 text-center animate-in fade-in duration-700">
                        <RefreshCw size={80} className="text-indigo-600 animate-spin mx-auto mb-8 opacity-30" />
                        <h2 key={progressIndex} className="text-3xl font-black text-slate-800 animate-in slide-in-from-bottom-2 duration-1000">
                            {progressMessage || "Iniciando generación..."}
                        </h2>
                        <p className="text-indigo-400 font-bold uppercase text-[10px] mt-4 tracking-[0.3em] animate-pulse">
                            Construyendo tu sesión de aprendizaje
                        </p>
                    </div>
                )}

                {gameData && !activeGame && (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 animate-in fade-in slide-in-from-bottom-4 duration-500 w-full">
                        <div onClick={() => setActiveGame('quiz')} className="bg-white p-5 rounded-[2rem] border border-slate-100 shadow-sm hover:shadow-lg cursor-pointer transition-all hover:-translate-y-1">
                            <div className="flex items-center gap-3 mb-2">
                                <div className="bg-blue-500 w-10 h-10 rounded-xl flex items-center justify-center text-white"><List size={20} /></div>
                                <h3 className="text-sm font-black leading-tight uppercase">Cuestionario</h3>
                            </div>
                            <p className="text-xs text-slate-500 font-medium">Evalúa tus conocimientos con opciones múltiples de 4 respuestas.</p>
                        </div>
                        <div onClick={() => setActiveGame('flashcards')} className="bg-white p-5 rounded-[2rem] border border-slate-100 shadow-sm hover:shadow-lg cursor-pointer transition-all hover:-translate-y-1">
                            <div className="flex items-center gap-3 mb-2">
                                <div className="bg-indigo-600 w-10 h-10 rounded-xl flex items-center justify-center text-white"><CreditCard size={20} /></div>
                                <h3 className="text-sm font-black leading-tight uppercase">Tarjetas Didácticas</h3>
                            </div>
                            <p className="text-xs text-slate-500 font-medium">Repasa los conceptos clave con tarjetas dinámicas interactivas 3D.</p>
                        </div>
                        <div onClick={() => setActiveGame('memory')} className="bg-white p-5 rounded-[2rem] border border-slate-100 shadow-sm hover:shadow-lg cursor-pointer transition-all hover:-translate-y-1">
                            <div className="flex items-center gap-3 mb-2">
                                <div className="bg-pink-500 w-10 h-10 rounded-xl flex items-center justify-center text-white"><Grid size={20} /></div>
                                <h3 className="text-sm font-black leading-tight uppercase">Memoria de Conceptos</h3>
                            </div>
                            <p className="text-xs text-slate-500 font-medium">Ejercita tu memoria emparejando los conceptos.</p>
                        </div>
                        <div onClick={() => setActiveGame('true_false')} className="bg-white p-5 rounded-[2rem] border border-slate-100 shadow-sm hover:shadow-lg cursor-pointer transition-all hover:-translate-y-1">
                            <div className="flex items-center gap-3 mb-2">
                                <div className="bg-orange-500 w-10 h-10 rounded-xl flex items-center justify-center text-white"><Timer size={20} /></div>
                                <h3 className="text-sm font-black leading-tight uppercase">Reacción Crítica</h3>
                            </div>
                            <p className="text-xs text-slate-500 font-medium">Juego veloz para afirmar si las oraciones mostradas son ciertas o falsas.</p>
                        </div>
                        <div onClick={() => setActiveGame('fill_blank')} className="bg-white p-5 rounded-[2rem] border border-slate-100 shadow-sm hover:shadow-lg cursor-pointer transition-all hover:-translate-y-1">
                            <div className="flex items-center gap-3 mb-2">
                                <div className="bg-cyan-500 w-10 h-10 rounded-xl flex items-center justify-center text-white"><Edit3 size={20} /></div>
                                <h3 className="text-sm font-black leading-tight uppercase">Completar Contexto</h3>
                            </div>
                            <p className="text-xs text-slate-500 font-medium">Encuentra la palabra faltante dentro de una frase.</p>
                        </div>
                        <div onClick={() => setActiveGame('word_search')} className="bg-white p-5 rounded-[2rem] border border-slate-100 shadow-sm hover:shadow-lg cursor-pointer transition-all hover:-translate-y-1">
                            <div className="flex items-center gap-3 mb-2">
                                <div className="bg-green-500 w-10 h-10 rounded-xl flex items-center justify-center text-white"><Type size={20} /></div>
                                <h3 className="text-sm font-black leading-tight uppercase">Sopa de Letras</h3>
                            </div>
                            <p className="text-xs text-slate-500 font-medium">Reconoce visualmente términos clave escondidos.</p>
                        </div>
                        <div onClick={() => setActiveGame('mind_map')} className="bg-white p-5 rounded-[2rem] border border-slate-100 shadow-sm hover:shadow-lg cursor-pointer transition-all hover:-translate-y-1">
                            <div className="flex items-center gap-3 mb-2">
                                <div className="bg-slate-900 w-10 h-10 rounded-xl flex items-center justify-center text-white"><Network size={20} /></div>
                                <h3 className="text-sm font-black leading-tight uppercase">Mapa Mental</h3>
                            </div>
                            <p className="text-xs text-slate-500 font-medium">Conoce la estructura lógica del tema en un diagrama.</p>
                        </div>
                        <div onClick={() => setActiveGame('cryptogram')} className="bg-white p-5 rounded-[2rem] border border-slate-100 shadow-sm hover:shadow-lg cursor-pointer transition-all hover:-translate-y-1">
                            <div className="flex items-center gap-3 mb-2">
                                <div className="bg-purple-600 w-10 h-10 rounded-xl flex items-center justify-center text-white"><Hash size={20} /></div>
                                <h3 className="text-sm font-black leading-tight uppercase">Letra Oculta</h3>
                            </div>
                            <p className="text-xs text-slate-500 font-medium">Descifra las definiciones adivinando carácter por carácter.</p>
                        </div>
                        <div onClick={() => setActiveGame('summary')} className="bg-white p-5 rounded-[2rem] border border-slate-100 shadow-sm hover:shadow-lg cursor-pointer transition-all hover:-translate-y-1">
                            <div className="flex items-center gap-3 mb-2">
                                <div className="bg-indigo-500 w-10 h-10 rounded-xl flex items-center justify-center text-white"><FileText size={20} /></div>
                                <h3 className="text-sm font-black leading-tight uppercase">Resumen</h3>
                            </div>
                            <p className="text-xs text-slate-500 font-medium">Ver el resumen educativo generado para esta sesión.</p>
                        </div>
                    </div>
                )}

                {activeGame && gameData && (
                    <div className="animate-in fade-in duration-300 w-full flex flex-col items-center">
                        <div className="w-full">
                            {activeGame === 'flashcards' && <FlashcardsGame cards={gameData.flashcards} summary={gameData.summary} />}
                            {activeGame === 'quiz' && <QuizGame data={gameData.quiz} />}
                            {activeGame === 'memory' && <MemoryGame data={gameData.memory} />}
                            {activeGame === 'true_false' && <TrueFalseGame data={gameData.true_false} />}
                            {activeGame === 'fill_blank' && <FillBlankGame data={gameData.fill_blank} />}
                            {activeGame === 'word_search' && <WordSearchGame data={gameData.word_search} onExit={() => setActiveGame(null)} />}
                            {activeGame === 'mind_map' && <MindMapGame data={gameData.mind_map} />}
                            {activeGame === 'cryptogram' && <CryptogramGame data={gameData.cryptogram} />}
                            {activeGame === 'summary' && <ResumenGame summary={gameData.summary} />}
                        </div>
                        <div className="mt-12 mb-8 flex justify-center w-full">
                            <button onClick={() => setActiveGame(null)} className="flex items-center gap-2 text-slate-400 font-black text-xs tracking-widest uppercase hover:text-indigo-600 transition-all border-2 border-slate-200 px-8 py-4 rounded-full bg-slate-50 hover:bg-white shadow-sm hover:scale-105 active:scale-95"><ChevronLeft size={16} /> Volver al menú</button>
                        </div>
                    </div>
                )}

                {!loading && !activeGame && !gameData && !viewLibrary && (
                    <div className="mt-12 flex justify-center">
                        <button onClick={() => setShowSettings(true)} className={`flex items-center gap-2 font-black text-[10px] uppercase tracking-widest transition-all group ${userApiKey ? 'text-green-500 hover:text-green-600' : 'text-slate-300 hover:text-indigo-500'}`}>
                            <Settings size={14} className="group-hover:rotate-90 transition-transform" /> Configuración de IA {userApiKey && '✓'}
                        </button>
                    </div>
                )}

                {!loading && !activeGame && (
                    <footer className="mt-16 pb-4 text-center">
                        <p className="text-[11px] font-bold text-slate-400 tracking-wider">
                            © {new Date().getFullYear()} Creada por PrometeoTec. Todos los derechos reservados.
                        </p>
                    </footer>
                )}
            </main>
        </div>
    );
};

export default App;
