
const $ = (s) => document.querySelector(s);

// ==========================================
// CONFIGURACIÓN GENERAL
// ==========================================

document.querySelectorAll('.year').forEach((e) => {
  e.textContent = new Date().getFullYear();
});

if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (e.isIntersecting) {
        e.target.classList.add('show');
        observer.unobserve(e.target);
      }
    });
  }, { threshold: 0.1 });

  document.querySelectorAll('.fade').forEach((e) => observer.observe(e));
}

const supabaseClient = window.supabaseClient;

// ==========================================
// FOTOGRAFÍAS DE LA GALERÍA PÚBLICA
// ==========================================

// Cuando subas tus fotografías a la carpeta "fotos-publicas"
// de GitHub, escribe aquí sus nombres.
//
// Ejemplo:
// { file: 'boda-1.jpg', title: 'Boda en la playa' },
// { file: 'retrato-1.webp', title: 'Sesión de retratos' },
//
// IMPORTANTE: escribe el nombre exacto del archivo,
// incluyendo su extensión (.jpg, .jpeg, .png o .webp).

const PUBLIC_PHOTOS = [
  { file: '1.jpg', title: '' },
  { file: '2.jpg', title: '' },
  { file: '3.jpg', title: '' },
  { file: '4.jpg', title: '' },
  { file: '5.jpg', title: '' },
  { file: '6.jpg', title: '' },
  { file: '7.jpg', title: '' },
  { file: '8.jpg', title: '' },
];

// ==========================================
// FUNCIONES AUXILIARES
// ==========================================

function safe(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[c]);
}

function showMessage(element, message) {
  if (!element) return;
  element.textContent = message;
  element.style.whiteSpace = 'pre-line';
}

function getErrorMessage(error) {
  if (!error) return 'Error desconocido.';

  return [
    'Mensaje: ' + (error.message || 'Sin mensaje'),
    'Código: ' + (error.code || 'No disponible'),
    'Detalle: ' + (error.details || 'Sin detalles'),
    'Ayuda: ' + (error.hint || 'Sin información adicional')
  ].join('\n');
}

// ==========================================
// PANEL DE ADMINISTRADOR
// ==========================================

const createForm = $('#createForm');

if (createForm) {
  const host = $('#clientList');
  const msg = $('#createMsg');
  const section = createForm.closest('.panel');
  const sectionHead = document.querySelector('.admin-list-heading');

  let currentAdminId = null;
  let checkingSession = false;

  if (section) section.hidden = true;
  if (sectionHead) sectionHead.hidden = true;
  if (host) host.hidden = true;

  // ==========================================
  // FORMULARIO DE INICIO DE SESIÓN
  // ==========================================

  const loginBox = document.createElement('div');

  loginBox.className = 'panel admin-panel';
  loginBox.style.maxWidth = '520px';
  loginBox.style.margin = '25px auto';

  loginBox.innerHTML = `
    <div class="kicker">Área privada</div>
    <h2>Acceso de administrador</h2>

    <p class="panel-description">
      Inicia sesión para gestionar tus galerías.
    </p>

    <form id="adminLogin">
      <div class="field">
        <label for="adminEmail">CORREO ELECTRÓNICO</label>
        <input
          id="adminEmail"
          type="email"
          required
          autocomplete="username"
          placeholder="Tu correo de administrador"
        >
      </div>

      <div class="field">
        <label for="adminPassword">CONTRASEÑA</label>
        <input
          id="adminPassword"
          type="password"
          required
          autocomplete="current-password"
          placeholder="Tu contraseña"
        >
      </div>

      <button class="btn admin-submit" type="submit">
        Iniciar sesión
      </button>

      <p id="loginMsg" class="small muted" role="status"></p>
    </form>
  `;

  if (section && section.parentElement) {
    section.parentElement.insertBefore(loginBox, section);
  } else {
    createForm.parentElement.insertBefore(loginBox, createForm);
  }

  const loginForm = $('#adminLogin');
  const loginMsg = $('#loginMsg');

  function showPanel(visible) {
    loginBox.hidden = visible;

    if (section) section.hidden = !visible;
    if (sectionHead) sectionHead.hidden = !visible;
    if (host) host.hidden = !visible;
  }

  function makeCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const values = new Uint32Array(6);

    crypto.getRandomValues(values);

    return 'RP-' + Array.from(values, n =>
      chars[n % chars.length]
    ).join('');
  }

  // ==========================================
  // CARGAR GALERÍAS
  // ==========================================

  async function loadGalleries() {
    if (!host || !supabaseClient) return;

    host.innerHTML = '<p class="muted">Cargando galerías...</p>';

    try {
      const { data, error } = await supabaseClient
        .from('clientes')
        .select(`
          id,
          nombre,
          galerias (
            id,
            codigo,
            fotografias (id)
          )
        `)
        .order('created_at', { ascending: false });

      if (error) throw error;

      if (!data || !data.length) {
        host.innerHTML =
          '<div class="empty">Todavía no has creado galerías.</div>';
        return;
      }

      host.innerHTML = data.map(client => {
        const gallery = client.galerias?.[0];

        if (!gallery) return '';

        const count = gallery.fotografias?.length || 0;

        return `
          <div class="client">
            <div>
              <strong>${safe(client.nombre)}</strong>
              <small>
                ${count} fotos · Código:
                <b>${safe(gallery.codigo)}</b>
              </small>
            </div>

            <div class="row">
              <button
                class="btn alt copy"
                type="button"
                data-code="${safe(gallery.codigo)}"
              >
                Copiar código
              </button>

              <button
                class="btn alt delete"
                type="button"
                data-client="${safe(client.id)}"
                data-gallery="${safe(gallery.id)}"
              >
                Eliminar
              </button>
            </div>
          </div>
        `;
      }).join('');

    } catch (error) {
      console.error('Error cargando galerías:', error);

      host.textContent =
        'No se pudieron cargar las galerías.\n' +
        getErrorMessage(error);
    }
  }

  // ==========================================
  // INICIAR SESIÓN
  // ==========================================

  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    if (!supabaseClient) {
      showMessage(
        loginMsg,
        'No se encontró la conexión con Supabase. Revisa supabase.js.'
      );
      return;
    }

    const email = $('#adminEmail').value.trim();
    const password = $('#adminPassword').value;
    const button = loginForm.querySelector('button[type="submit"]');

    button.disabled = true;
    showMessage(loginMsg, 'Comprobando acceso...');

    try {
      const { data, error } =
        await supabaseClient.auth.signInWithPassword({
          email,
          password
        });

      if (error) throw error;

      if (!data?.user) {
        throw new Error('No se encontró un usuario válido.');
      }

      currentAdminId = data.user.id;

      showMessage(loginMsg, '');
      showPanel(true);

      await loadGalleries();

    } catch (error) {
      console.error('Error de inicio de sesión:', error);

      showMessage(
        loginMsg,
        'No se pudo iniciar sesión.\n' + getErrorMessage(error)
      );

    } finally {
      button.disabled = false;
    }
  });

  // ==========================================
  // CREAR GALERÍA
  // ==========================================

  createForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    if (!supabaseClient) {
      showMessage(msg, 'No se encontró la conexión con Supabase.');
      return;
    }

    const files = Array.from($('#clientPhotos').files || []);
    const name = $('#clientName').value.trim();

    if (!name || !files.length) {
      showMessage(
        msg,
        'Escribe el nombre y selecciona al menos una fotografía.'
      );
      return;
    }

    if (files.some(file => file.size > 20 * 1024 * 1024)) {
      showMessage(
        msg,
        'Cada fotografía debe pesar menos de 20 MB.'
      );
      return;
    }

    if (files.some(file =>
      !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)
    )) {
      showMessage(
        msg,
        'Solo se permiten fotografías JPG, PNG o WEBP.'
      );
      return;
    }

    const button = createForm.querySelector('button[type="submit"]');

    button.disabled = true;

    let currentStep = 'Verificando sesión';
    let clientId = null;
    let galleryId = null;
    const uploadedPaths = [];

    showMessage(msg, 'Preparando la galería...');

    try {
      currentStep = 'Verificando sesión del administrador';
      showMessage(msg, currentStep + '...');

      const { data: userData, error: userError } =
        await supabaseClient.auth.getUser();

      if (userError) throw userError;

      if (!userData?.user) {
        throw new Error(
          'Tu sesión no es válida. Cierra sesión e inicia nuevamente.'
        );
      }

      currentStep = 'Comprobando disponibilidad del código';
      showMessage(msg, currentStep + '...');

      let code;
      let exists = true;

      while (exists) {
        code = makeCode();

        const result = await supabaseClient
          .from('galerias')
          .select('id')
          .eq('codigo', code)
          .maybeSingle();

        if (result.error) throw result.error;

        exists = !!result.data;
      }

      currentStep = 'Creando cliente en la tabla clientes';
      showMessage(msg, currentStep + '...');

      const { data: client, error: clientError } =
        await supabaseClient
          .from('clientes')
          .insert({ nombre: name })
          .select()
          .single();

      if (clientError) throw clientError;

      if (!client?.id) {
        throw new Error('Supabase no devolvió el identificador del cliente.');
      }

      clientId = client.id;

      currentStep = 'Creando galería en la tabla galerias';
      showMessage(msg, currentStep + '...');

      const { data: gallery, error: galleryError } =
        await supabaseClient
          .from('galerias')
          .insert({
            cliente_id: clientId,
            codigo: code,
            activa: true
          })
          .select()
          .single();

      if (galleryError) throw galleryError;

      if (!gallery?.id) {
        throw new Error('Supabase no devolvió el identificador de la galería.');
      }

      galleryId = gallery.id;

      for (const file of files) {
        currentStep = 'Subiendo fotografía: ' + file.name;
        showMessage(msg, currentStep + '...');

        const cleanName = file.name.replace(
          /[^a-zA-Z0-9._-]/g,
          '_'
        );

        const path =
          `${code}/${crypto.randomUUID()}-${cleanName}`;

        const { error: uploadError } =
          await supabaseClient
            .storage
            .from('galerias-clientes')
            .upload(path, file, {
              contentType: file.type,
              upsert: false
            });

        if (uploadError) throw uploadError;

        uploadedPaths.push(path);

        currentStep = 'Registrando fotografía en la tabla fotografias';
        showMessage(msg, currentStep + '...');

        const { error: photoError } =
          await supabaseClient
            .from('fotografias')
            .insert({
              galeria_id: galleryId,
              nombre_archivo: file.name,
              ruta_archivo: path
            });

        if (photoError) throw photoError;
      }

      showMessage(
        msg,
        `¡Galería creada correctamente!\nCódigo del cliente: ${code}`
      );

      const copyButton = document.createElement('button');

      copyButton.type = 'button';
      copyButton.className = 'btn alt';
      copyButton.textContent = 'Copiar código';
      copyButton.style.marginLeft = '8px';

      copyButton.onclick = async () => {
        try {
          await navigator.clipboard.writeText(code);
          copyButton.textContent = '¡Copiado!';
        } catch {
          showMessage(msg, `Código de la galería: ${code}`);
        }
      };

      msg.appendChild(document.createTextNode(' '));
      msg.appendChild(copyButton);

      createForm.reset();

      await loadGalleries();

    } catch (error) {
      console.error('Error creando galería:', error);

      if (uploadedPaths.length) {
        const { error: storageCleanupError } =
          await supabaseClient.storage
            .from('galerias-clientes')
            .remove(uploadedPaths);

        if (storageCleanupError) {
          console.error('Error limpiando archivos:', storageCleanupError);
        }
      }

      if (galleryId) {
        const { error: galleryCleanupError } =
          await supabaseClient
            .from('galerias')
            .delete()
            .eq('id', galleryId);

        if (galleryCleanupError) {
          console.error('Error limpiando galería:', galleryCleanupError);
        }
      }

      if (clientId) {
        const { error: clientCleanupError } =
          await supabaseClient
            .from('clientes')
            .delete()
            .eq('id', clientId);

        if (clientCleanupError) {
          console.error('Error limpiando cliente:', clientCleanupError);
        }
      }

      showMessage(
        msg,
        'NO SE PUDO CREAR LA GALERÍA.\n\n' +
        'PASO QUE FALLÓ: ' + currentStep + '\n\n' +
        getErrorMessage(error)
      );

    } finally {
      button.disabled = false;
    }
  });

  // ==========================================
  // COPIAR Y ELIMINAR GALERÍAS
  // ==========================================

  host.addEventListener('click', async (e) => {
    const copyButton = e.target.closest('.copy');

    if (copyButton) {
      try {
        await navigator.clipboard.writeText(copyButton.dataset.code);
        copyButton.textContent = '¡Copiado!';
      } catch {
        alert(
          'No se pudo copiar automáticamente. Código: ' +
          copyButton.dataset.code
        );
      }
      return;
    }

    const deleteButton = e.target.closest('.delete');

    if (!deleteButton) return;

    if (!confirm(
      '¿Seguro que deseas eliminar esta galería y sus fotografías?'
    )) {
      return;
    }

    deleteButton.disabled = true;
    deleteButton.textContent = 'Eliminando...';

    const galleryId = deleteButton.dataset.gallery;
    const clientId = deleteButton.dataset.client;

    try {
      const { data: photos, error: readError } =
        await supabaseClient
          .from('fotografias')
          .select('ruta_archivo')
          .eq('galeria_id', galleryId);

      if (readError) throw readError;

      const paths = (photos || []).map(
        photo => photo.ruta_archivo
      );

      if (paths.length) {
        const { error: storageError } =
          await supabaseClient
            .storage
            .from('galerias-clientes')
            .remove(paths);

        if (storageError) throw storageError;
      }

      const { error: galleryError } =
        await supabaseClient
          .from('galerias')
          .delete()
          .eq('id', galleryId);

      if (galleryError) throw galleryError;

      const { error: clientError } =
        await supabaseClient
          .from('clientes')
          .delete()
          .eq('id', clientId);

      if (clientError) throw clientError;

      await loadGalleries();

    } catch (error) {
      console.error('Error eliminando galería:', error);

      alert(
        'No se pudo eliminar la galería.\n\n' +
        getErrorMessage(error)
      );

      deleteButton.disabled = false;
      deleteButton.textContent = 'Eliminar';
    }
  });

  // ==========================================
  // CERRAR SESIÓN
  // ==========================================

  const logout = document.createElement('button');

  logout.type = 'button';
  logout.className = 'btn alt';
  logout.textContent = 'Cerrar sesión';
  logout.style.marginTop = '20px';

  logout.addEventListener('click', async () => {
    logout.disabled = true;
    logout.textContent = 'Cerrando sesión...';

    try {
      const { error } = await supabaseClient.auth.signOut({
        scope: 'local'
      });

      if (error) throw error;

      currentAdminId = null;
      showPanel(false);

      showMessage(
        loginMsg,
        'Has cerrado sesión. Puedes iniciar sesión nuevamente.'
      );

      loginForm.reset();

    } catch (error) {
      console.error(error);

      alert(
        'No se pudo cerrar la sesión.\n' +
        getErrorMessage(error)
      );

    } finally {
      logout.disabled = false;
      logout.textContent = 'Cerrar sesión';
    }
  });

  if (section) {
    section.appendChild(logout);
  }

  // ==========================================
  // VERIFICAR SESIÓN
  // ==========================================

  async function checkSession() {
    if (!supabaseClient || checkingSession) return;

    checkingSession = true;

    try {
      const { data, error } =
        await supabaseClient.auth.getUser();

      if (error || !data?.user) {
        currentAdminId = null;
        showPanel(false);

        await supabaseClient.auth.signOut({
          scope: 'local'
        }).catch(() => {});

        showMessage(
          loginMsg,
          'Tu sesión ya no es válida. Inicia sesión para continuar.'
        );

        return;
      }

      const userId = data.user.id;
      const changedUser = currentAdminId !== userId;

      currentAdminId = userId;

      showPanel(true);

      if (changedUser) {
        await loadGalleries();
      }

    } catch (error) {
      console.error('No se pudo verificar la sesión:', error);

      showPanel(false);

      showMessage(
        loginMsg,
        'No se pudo verificar tu sesión.\n' +
        getErrorMessage(error)
      );

    } finally {
      checkingSession = false;
    }
  }

  checkSession();

  window.addEventListener('focus', checkSession);

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) checkSession();
  });

  window.setInterval(checkSession, 60000);

  supabaseClient?.auth?.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT') {
      currentAdminId = null;
      showPanel(false);

      showMessage(
        loginMsg,
        'Sesión cerrada. Inicia sesión para continuar.'
      );

    } else if (event === 'SIGNED_IN') {
      window.setTimeout(checkSession, 0);
    }
  });
}

// ==========================================
// ACCESO DE CLIENTES
// ==========================================

const accessForm = $('#accessForm');

if (accessForm) {
  accessForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    const msg = $('#accessMsg');
    const codeInput = $('#code');

    const button = accessForm.querySelector(
      'button[type="submit"]'
    );

    if (!supabaseClient) {
      showMessage(
        msg,
        'No se pudo conectar con el servidor. Inténtalo más tarde.'
      );
      return;
    }

    const code = codeInput.value.trim().toUpperCase();

    if (!/^RP-[A-HJ-NP-Z2-9]{6}$/.test(code)) {
      showMessage(
        msg,
        'Escribe un código válido. Ejemplo: RP-7K4M2Q'
      );
      return;
    }

    if (button) button.disabled = true;

    showMessage(
      msg,
      'Buscando tu galería. Espera un momento...'
    );

    try {
      const { data, error } =
        await supabaseClient.functions.invoke(
          'ver-galeria',
          {
            body: { code }
          }
        );

      if (error) {
        console.error('Error al consultar la galería:', error);

        throw new Error(
          data?.error ||
          error.message ||
          'No se pudo abrir la galería. Comprueba el código.'
        );
      }

      if (!data || !Array.isArray(data.images)) {
        throw new Error(
          data?.error ||
          'El servidor no devolvió una galería válida.'
        );
      }

      sessionStorage.setItem(
        'rp_client_gallery',
        JSON.stringify(data)
      );

      showMessage(
        msg,
        '¡Código correcto! Abriendo tu galería...'
      );

      window.location.href = 'cliente.html';

    } catch (error) {
      console.error('Error de acceso:', error);

      showMessage(
        msg,
        error.message || 'Ocurrió un error. Inténtalo nuevamente.'
      );

    } finally {
      if (button) button.disabled = false;
    }
  });
}

// ==========================================
// GALERÍA PRIVADA DEL CLIENTE
// ==========================================

const photosHost = $('#clientPhotos');

if (photosHost && !createForm) {
  const title = $('#clientTitle');
  const subtitle = $('#clientSub');
  const downloadAll = $('#downloadAll');

  const lightbox = $('#lightbox');
  const lightboxImage = $('#lightboxImage');
  const lightboxClose = $('#lightboxClose');
  const lightboxPrev = $('#lightboxPrev');
  const lightboxNext = $('#lightboxNext');
  const lightboxCounter = $('#lightboxCounter');
  const lightboxDownload = $('#lightboxDownload');

  let gallery = null;
  let currentIndex = 0;

  function showGalleryError(message) {
    if (title) {
      title.textContent = 'Galería no disponible';
    }

    if (subtitle) {
      subtitle.textContent = message;
    }

    photosHost.innerHTML = '';

    if (downloadAll) {
      downloadAll.hidden = true;
    }
  }

  try {
    const saved = sessionStorage.getItem('rp_client_gallery');
    gallery = saved ? JSON.parse(saved) : null;
  } catch {
    gallery = null;
  }

  // ==========================================
  // ANIMACIONES
  // ==========================================

  const revealStyle = document.createElement('style');

  revealStyle.textContent = `
    .photo-card {
      position: relative;
      overflow: hidden;
      border-radius: 12px;
      cursor: pointer;
      opacity: 0;
      transform: translateY(25px);
      transition: opacity .65s ease, transform .65s ease;
    }

    .photo-card.visible {
      opacity: 1;
      transform: translateY(0);
    }

    .photo-card img {
      width: 100%;
      height: 260px;
      object-fit: cover;
      display: block;
      transition: transform .5s ease;
    }

    .photo-card:hover img {
      transform: scale(1.045);
    }

    .photo-download {
      position: absolute;
      left: 12px;
      right: 12px;
      bottom: 12px;
      width: calc(100% - 24px);
      z-index: 2;
      background: rgba(0, 0, 0, .8);
      color: white;
      border: 1px solid rgba(255,255,255,.35);
      cursor: pointer;
    }

    @media (prefers-reduced-motion: reduce) {
      .photo-card {
        opacity: 1;
        transform: none;
        transition: none;
      }

      .photo-card img {
        transition: none;
      }
    }
  `;

  document.head.appendChild(revealStyle);

  // ==========================================
  // DESCARGAR FOTOGRAFÍAS
  // ==========================================

  function cleanFilename(name) {
    const filename = String(name || 'fotografia')
      .split(/[\\/]/)
      .pop()
      .replace(/[<>:"|?*\u0000-\u001F]/g, '_')
      .trim();

    return filename || 'fotografia';
  }

  async function downloadPhoto(photo) {
    if (!photo?.url) {
      throw new Error('La fotografía no tiene una dirección válida.');
    }

    const response = await fetch(photo.url);

    if (!response.ok) {
      throw new Error('No se pudo obtener la fotografía.');
    }

    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);

    const link = document.createElement('a');

    link.href = objectUrl;
    link.download = cleanFilename(photo.name);

    document.body.appendChild(link);
    link.click();
    link.remove();

    window.setTimeout(() => {
      URL.revokeObjectURL(objectUrl);
    }, 3000);
  }

  // ==========================================
  // VISUALIZADOR PRIVADO
  // ==========================================

  function openLightbox(index) {
    if (
      !gallery ||
      !gallery.images.length ||
      !lightbox ||
      !lightboxImage
    ) {
      return;
    }

    currentIndex = index;

    const photo = gallery.images[currentIndex];

    lightboxImage.src = photo.url;
    lightboxImage.alt = photo.name || 'Fotografía';

    if (lightboxCounter) {
      lightboxCounter.textContent =
        `${currentIndex + 1} / ${gallery.images.length}`;
    }

    if (lightboxPrev) {
      lightboxPrev.hidden = gallery.images.length <= 1;
    }

    if (lightboxNext) {
      lightboxNext.hidden = gallery.images.length <= 1;
    }

    lightbox.classList.add('open');
    lightbox.setAttribute('aria-hidden', 'false');

    document.body.style.overflow = 'hidden';
  }

  function closeLightbox() {
    if (!lightbox) return;

    lightbox.classList.remove('open');
    lightbox.setAttribute('aria-hidden', 'true');

    document.body.style.overflow = '';
  }

  function previousPhoto() {
    if (!gallery || gallery.images.length <= 1) return;

    currentIndex =
      (currentIndex - 1 + gallery.images.length) %
      gallery.images.length;

    openLightbox(currentIndex);
  }

  function nextPhoto() {
    if (!gallery || gallery.images.length <= 1) return;

    currentIndex =
      (currentIndex + 1) % gallery.images.length;

    openLightbox(currentIndex);
  }

  if (lightboxClose) {
    lightboxClose.addEventListener('click', closeLightbox);
  }

  if (lightboxPrev) {
    lightboxPrev.addEventListener('click', previousPhoto);
  }

  if (lightboxNext) {
    lightboxNext.addEventListener('click', nextPhoto);
  }

  if (lightbox) {
    lightbox.addEventListener('click', (event) => {
      if (event.target === lightbox) {
        closeLightbox();
      }
    });
  }

  document.addEventListener('keydown', (event) => {
    if (!lightbox?.classList.contains('open')) return;

    if (event.key === 'Escape') closeLightbox();
    if (event.key === 'ArrowLeft') previousPhoto();
    if (event.key === 'ArrowRight') nextPhoto();
  });

  if (lightboxDownload) {
    lightboxDownload.addEventListener('click', async () => {
      const photo = gallery?.images?.[currentIndex];

      if (!photo) return;

      lightboxDownload.disabled = true;
      lightboxDownload.textContent = 'Descargando...';

      try {
        await downloadPhoto(photo);
        lightboxDownload.textContent = 'Descargar fotografía';

      } catch (error) {
        console.error(error);
        alert('No se pudo descargar la fotografía. Inténtalo nuevamente.');

        lightboxDownload.textContent = 'Descargar fotografía';

      } finally {
        lightboxDownload.disabled = false;
      }
    });
  }

  // ==========================================
  // MOSTRAR GALERÍA PRIVADA
  // ==========================================

  if (!gallery || !Array.isArray(gallery.images)) {
    showGalleryError(
      'Vuelve a la página de acceso e introduce tu código.'
    );

  } else {
    if (title) {
      title.textContent = gallery.name || 'Tu galería privada';
    }

    if (subtitle) {
      subtitle.textContent =
        `${gallery.images.length} fotografías · Código ${gallery.code || ''}`;
    }

    if (!gallery.images.length) {
      photosHost.innerHTML =
        '<div class="empty">Todavía no hay fotografías en esta galería.</div>';

      if (downloadAll) {
        downloadAll.hidden = true;
      }

    } else {
      photosHost.innerHTML = '';

      gallery.images.forEach((photo, index) => {
        const card = document.createElement('div');
        card.className = 'photo-card';

        const image = document.createElement('img');

        image.src = photo.url;
        image.alt = `Fotografía ${index + 1}`;
        image.loading = 'lazy';

        image.addEventListener('click', () => {
          openLightbox(index);
        });

        const downloadButton = document.createElement('button');

        downloadButton.type = 'button';
        downloadButton.className = 'btn alt photo-download';
        downloadButton.textContent = 'Descargar fotografía';

        downloadButton.addEventListener('click', async (event) => {
          event.stopPropagation();

          downloadButton.disabled = true;
          downloadButton.textContent = 'Descargando...';

          try {
            await downloadPhoto(photo);
            downloadButton.textContent = 'Descargar fotografía';

          } catch (error) {
            console.error(error);

            alert(
              'No se pudo descargar esta fotografía. Inténtalo nuevamente.'
            );

            downloadButton.textContent = 'Descargar fotografía';

          } finally {
            downloadButton.disabled = false;
          }
        });

        card.appendChild(image);
        card.appendChild(downloadButton);

        photosHost.appendChild(card);
      });

      const cards = photosHost.querySelectorAll('.photo-card');

      if ('IntersectionObserver' in window) {
        const observer = new IntersectionObserver((entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.add('visible');
              observer.unobserve(entry.target);
            }
          });
        }, { threshold: 0.12 });

        cards.forEach(card => observer.observe(card));

      } else {
        cards.forEach(card => card.classList.add('visible'));
      }

      // ==========================================
      // DESCARGAR TODAS LAS FOTOGRAFÍAS
      // ==========================================

      if (downloadAll) {
        downloadAll.hidden = false;

        downloadAll.addEventListener('click', async () => {
          downloadAll.disabled = true;

          try {
            for (let i = 0; i < gallery.images.length; i++) {
              downloadAll.textContent =
                `Descargando ${i + 1} de ${gallery.images.length}...`;

              await downloadPhoto(gallery.images[i]);

              await new Promise(resolve => {
                window.setTimeout(resolve, 500);
              });
            }

            downloadAll.textContent = '¡Descargas preparadas!';

            window.setTimeout(() => {
              downloadAll.textContent = 'Descargar todas las fotos';
            }, 2500);

          } catch (error) {
            console.error(error);

            alert(
              'Una fotografía no pudo descargarse. Puedes intentar descargarla individualmente.'
            );

            downloadAll.textContent = 'Descargar todas las fotos';

          } finally {
            downloadAll.disabled = false;
          }
        });
      }
    }
  }
}


// ==========================================
// GALERÍA PÚBLICA DE RODRÍGUEZ PHOTOGRAPHY
// ==========================================

const publicGrid = $('#publicGrid');

if (publicGrid) {
  const publicLightbox = $('#publicLightbox');
  const publicLightboxImage = $('#publicLightboxImage');
  const publicLightboxClose = $('#publicLightboxClose');
  const publicLightboxPrev = $('#publicLightboxPrev');
  const publicLightboxNext = $('#publicLightboxNext');
  const publicLightboxCaption = $('#publicLightboxCaption');
  const publicLightboxCounter = $('#publicLightboxCounter');

  let publicCurrentIndex = 0;
  let touchStartX = 0;
  let touchStartY = 0;

  // ==========================================
  // DIRECCIÓN DE LAS FOTOGRAFÍAS
  // ==========================================

  function getPublicPhotoUrl(filename) {
    return 'fotos-publicas/' + encodeURIComponent(filename);
  }

  // ==========================================
  // ABRIR VISUALIZADOR
  // ==========================================

  function openPublicLightbox(index) {
    if (
      !publicLightbox ||
      !publicLightboxImage ||
      !PUBLIC_PHOTOS.length
    ) {
      return;
    }

    publicCurrentIndex = index;

    const photo = PUBLIC_PHOTOS[publicCurrentIndex];

    publicLightboxImage.src = getPublicPhotoUrl(photo.file);

    publicLightboxImage.alt =
      photo.title || 'Fotografía de Rodríguez Photography';

    if (publicLightboxCaption) {
      publicLightboxCaption.textContent = photo.title || '';
    }

    if (publicLightboxCounter) {
      publicLightboxCounter.textContent =
        `${publicCurrentIndex + 1} / ${PUBLIC_PHOTOS.length}`;
    }

    if (publicLightboxPrev) {
      publicLightboxPrev.hidden = PUBLIC_PHOTOS.length <= 1;
    }

    if (publicLightboxNext) {
      publicLightboxNext.hidden = PUBLIC_PHOTOS.length <= 1;
    }

    publicLightbox.classList.add('open');
    publicLightbox.setAttribute('aria-hidden', 'false');

    document.body.classList.add('lightbox-open');

    publicLightbox.focus({
      preventScroll: true
    });
  }

  // ==========================================
  // CERRAR VISUALIZADOR
  // ==========================================

  function closePublicLightbox() {
    if (!publicLightbox) return;

    publicLightbox.classList.remove('open');

    publicLightbox.setAttribute('aria-hidden', 'true');

    document.body.classList.remove('lightbox-open');

    if (publicLightboxImage) {
      publicLightboxImage.removeAttribute('src');
    }
  }

  // ==========================================
  // FOTOGRAFÍA ANTERIOR
  // ==========================================

  function previousPublicPhoto() {
    if (PUBLIC_PHOTOS.length <= 1) return;

    publicCurrentIndex =
      (publicCurrentIndex - 1 + PUBLIC_PHOTOS.length) %
      PUBLIC_PHOTOS.length;

    openPublicLightbox(publicCurrentIndex);
  }

  // ==========================================
  // FOTOGRAFÍA SIGUIENTE
  // ==========================================

  function nextPublicPhoto() {
    if (PUBLIC_PHOTOS.length <= 1) return;

    publicCurrentIndex =
      (publicCurrentIndex + 1) % PUBLIC_PHOTOS.length;

    openPublicLightbox(publicCurrentIndex);
  }

  // ==========================================
  // BOTONES DEL VISUALIZADOR
  // ==========================================

  publicLightboxClose?.addEventListener(
    'click',
    closePublicLightbox
  );

  publicLightboxPrev?.addEventListener(
    'click',
    previousPublicPhoto
  );

  publicLightboxNext?.addEventListener(
    'click',
    nextPublicPhoto
  );

  // Cerrar al pulsar fuera de la fotografía.

  publicLightbox?.addEventListener('click', (event) => {
    if (event.target === publicLightbox) {
      closePublicLightbox();
    }
  });

  // ==========================================
  // CONTROL CON TECLADO
  // ==========================================

  document.addEventListener('keydown', (event) => {
    if (!publicLightbox?.classList.contains('open')) {
      return;
    }

    if (event.key === 'Escape') {
      closePublicLightbox();
    }

    if (event.key === 'ArrowLeft') {
      previousPublicPhoto();
    }

    if (event.key === 'ArrowRight') {
      nextPublicPhoto();
    }
  });

  // ==========================================
  // DESLIZAR CON EL DEDO EN TELÉFONOS
  // ==========================================

  publicLightbox?.addEventListener('touchstart', (event) => {
    if (!publicLightbox.classList.contains('open')) {
      return;
    }

    const touch = event.changedTouches[0];

    touchStartX = touch.clientX;
    touchStartY = touch.clientY;

  }, { passive: true });

  publicLightbox?.addEventListener('touchend', (event) => {
    if (!publicLightbox.classList.contains('open')) {
      return;
    }

    const touch = event.changedTouches[0];

    const differenceX = touch.clientX - touchStartX;
    const differenceY = touch.clientY - touchStartY;

    // Ignorar movimientos demasiado pequeños
    // y movimientos principalmente verticales.

    if (
      Math.abs(differenceX) < 55 ||
      Math.abs(differenceX) < Math.abs(differenceY) * 1.2
    ) {
      return;
    }

    if (differenceX < 0) {
      nextPublicPhoto();
    } else {
      previousPublicPhoto();
    }

  }, { passive: true });

  // ==========================================
  // MOSTRAR FOTOGRAFÍAS PÚBLICAS
  // ==========================================

  function renderPublicGallery() {
    publicGrid.innerHTML = '';

    if (!PUBLIC_PHOTOS.length) {
      const empty = document.createElement('div');

      empty.className = 'public-empty';

      empty.textContent =
        'Próximamente encontrarás aquí una selección de nuestros mejores trabajos.';

      publicGrid.appendChild(empty);

      return;
    }

    PUBLIC_PHOTOS.forEach((photo, index) => {
      const card = document.createElement('button');

      card.type = 'button';
      card.className = 'public-photo';

      card.setAttribute(
        'aria-label',
        'Ver fotografía ' + (photo.title || (index + 1))
      );

      const image = document.createElement('img');

      image.src = getPublicPhotoUrl(photo.file);

      image.alt =
        photo.title || 'Fotografía de Rodríguez Photography';

      image.loading = index < 4 ? 'eager' : 'lazy';
      image.decoding = 'async';

      const caption = document.createElement('span');

      caption.className = 'public-photo-caption';
      caption.textContent = photo.title || '';

      card.appendChild(image);

      if (photo.title) {
        card.appendChild(caption);
      }

      // Abrir fotografía al tocarla o pulsarla.

      card.addEventListener('click', () => {
        openPublicLightbox(index);
      });

      // Avisar si una imagen no carga.

      image.addEventListener('error', () => {
        card.classList.add('photo-error');

        image.alt = 'No se pudo cargar esta fotografía';

        if (!caption.textContent) {
          caption.textContent = 'No se pudo cargar la fotografía';

          card.appendChild(caption);
        }
      });

      publicGrid.appendChild(card);
    });
  }

  renderPublicGallery();
}
