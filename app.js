
const $ = (s) => document.querySelector(s);

// Animaciones y año del sitio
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

// Comprobar conexión con Supabase
const supabaseClient = window.supabaseClient;

// Funciones auxiliares
function safe(value) {
  return String(value).replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[c]);
}

function showMessage(element, message) {
  if (element) element.textContent = message;
}

// ==========================================
// PANEL DE ADMINISTRADOR
// ==========================================

const createForm = $('#createForm');

if (createForm) {
  const host = $('#clientList');
  const msg = $('#createMsg');
  const section = createForm.closest('.panel');
  const sectionHead = document.querySelector('.sectionhead');
  const notice = document.querySelector('.notice');

  if (section) section.hidden = true;
  if (sectionHead) sectionHead.hidden = true;
  if (host) host.hidden = true;

  const loginBox = document.createElement('div');
  loginBox.className = 'panel';
  loginBox.style.maxWidth = '520px';
  loginBox.style.margin = '25px auto';

  loginBox.innerHTML = `
    <h2>Acceso de administrador</h2>
    <form id="adminLogin">
      <div class="field">
        <label for="adminEmail">CORREO ELECTRÓNICO</label>
        <input id="adminEmail" type="email" required
          placeholder="Tu correo de administrador">
      </div>
      <div class="field">
        <label for="adminPassword">CONTRASEÑA</label>
        <input id="adminPassword" type="password" required
          placeholder="Tu contraseña">
      </div>
      <button class="btn" type="submit">Iniciar sesión</button>
      <p id="loginMsg" class="small muted" role="status"></p>
    </form>
  `;

  if (notice) notice.insertAdjacentElement('afterend', loginBox);
  else createForm.parentElement.insertBefore(loginBox, createForm);

  if (notice) {
    notice.innerHTML =
      '<strong>Panel privado:</strong> inicia sesión para gestionar tus galerías.';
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

  async function loadGalleries() {
    if (!host) return;

    host.innerHTML = '<p class="muted">Cargando galerías...</p>';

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

    if (error) {
      host.textContent = 'No se pudieron cargar las galerías: ' + error.message;
      return;
    }

    if (!data || !data.length) {
      host.innerHTML = '<div class="empty">Todavía no has creado galerías.</div>';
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
            <small>${count} fotos · Código: <b>${safe(gallery.codigo)}</b></small>
          </div>
          <div class="row">
            <button class="btn alt copy" type="button"
              data-code="${safe(gallery.codigo)}">Copiar código</button>
            <button class="btn alt delete" type="button"
              data-client="${safe(client.id)}"
              data-gallery="${safe(gallery.id)}">Eliminar</button>
          </div>
        </div>
      `;
    }).join('');
  }

  // Inicio de sesión
  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    if (!supabaseClient) {
      showMessage(loginMsg, 'No se encontró la conexión con Supabase. Revisa supabase.js.');
      return;
    }

    const email = $('#adminEmail').value.trim();
    const password = $('#adminPassword').value;

    showMessage(loginMsg, 'Comprobando acceso...');

    const { error } = await supabaseClient.auth.signInWithPassword({
      email,
      password
    });

    if (error) {
      showMessage(loginMsg, 'No se pudo iniciar sesión. Revisa el correo y la contraseña.');
      return;
    }

    showMessage(loginMsg, '');
    showPanel(true);
    await loadGalleries();
  });

  // Crear galería y subir fotografías
  createForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    const files = Array.from($('#clientPhotos').files || []);
    const name = $('#clientName').value.trim();

    if (!name || !files.length) return;

    if (files.some(file => file.size > 20 * 1024 * 1024)) {
      showMessage(msg, 'Cada fotografía debe pesar menos de 20 MB.');
      return;
    }

    if (files.some(file =>
      !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)
    )) {
      showMessage(msg, 'Solo se permiten fotografías JPG, PNG o WEBP.');
      return;
    }

    const button = createForm.querySelector('button[type="submit"]');
    button.disabled = true;
    showMessage(msg, 'Creando galería y subiendo fotografías. Espera...');

    let clientId = null;
    let galleryId = null;
    const uploadedPaths = [];

    try {
      const { data: sessionData } = await supabaseClient.auth.getSession();

      if (!sessionData.session) {
        throw new Error('Tu sesión ha caducado. Inicia sesión nuevamente.');
      }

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

      const { data: client, error: clientError } = await supabaseClient
        .from('clientes')
        .insert({ nombre: name })
        .select()
        .single();

      if (clientError) throw clientError;
      clientId = client.id;

      const { data: gallery, error: galleryError } = await supabaseClient
        .from('galerias')
        .insert({
          cliente_id: clientId,
          codigo: code,
          activa: true
        })
        .select()
        .single();

      if (galleryError) throw galleryError;
      galleryId = gallery.id;

      for (const file of files) {
        const cleanName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const path = `${code}/${crypto.randomUUID()}-${cleanName}`;

        const { error: uploadError } = await supabaseClient
          .storage
          .from('galerias-clientes')
          .upload(path, file, {
            contentType: file.type,
            upsert: false
          });

        if (uploadError) throw uploadError;
        uploadedPaths.push(path);

        const { error: photoError } = await supabaseClient
          .from('fotografias')
          .insert({
            galeria_id: galleryId,
            nombre_archivo: file.name,
            ruta_archivo: path
          });

        if (photoError) throw photoError;
      }

      showMessage(msg, `¡Galería creada! Código del cliente: ${code}`);

      const copyButton = document.createElement('button');
      copyButton.type = 'button';
      copyButton.className = 'btn alt';
      copyButton.textContent = 'Copiar código';

      copyButton.onclick = async () => {
        await navigator.clipboard.writeText(code);
        copyButton.textContent = '¡Copiado!';
      };

      msg.appendChild(document.createTextNode(' '));
      msg.appendChild(copyButton);

      createForm.reset();
      await loadGalleries();

    } catch (error) {
      console.error(error);

      if (uploadedPaths.length) {
        await supabaseClient.storage
          .from('galerias-clientes')
          .remove(uploadedPaths);
      }

      if (galleryId) {
        await supabaseClient.from('galerias').delete().eq('id', galleryId);
      }

      if (clientId) {
        await supabaseClient.from('clientes').delete().eq('id', clientId);
      }

      showMessage(msg, 'No se pudo completar la galería: ' + error.message);

    } finally {
      button.disabled = false;
    }
  });

  // Copiar y eliminar galerías
  host.addEventListener('click', async (e) => {
    const copyButton = e.target.closest('.copy');

    if (copyButton) {
      await navigator.clipboard.writeText(copyButton.dataset.code);
      copyButton.textContent = '¡Copiado!';
      return;
    }

    const deleteButton = e.target.closest('.delete');

    if (deleteButton) {
      if (!confirm('¿Seguro que deseas eliminar esta galería y sus fotografías?')) return;

      const galleryId = deleteButton.dataset.gallery;
      const clientId = deleteButton.dataset.client;

      const { data: photos, error: readError } = await supabaseClient
        .from('fotografias')
        .select('ruta_archivo')
        .eq('galeria_id', galleryId);

      if (readError) {
        alert('No se pudo consultar la galería.');
        return;
      }

      const paths = (photos || []).map(photo => photo.ruta_archivo);

      if (paths.length) {
        const { error } = await supabaseClient.storage
          .from('galerias-clientes')
          .remove(paths);

        if (error) {
          alert('No se pudieron eliminar las fotografías del almacenamiento.');
          return;
        }
      }

      const { error: galleryError } = await supabaseClient
        .from('galerias')
        .delete()
        .eq('id', galleryId);

      if (galleryError) {
        alert('No se pudo eliminar la galería.');
        return;
      }

      const { error: clientError } = await supabaseClient
        .from('clientes')
        .delete()
        .eq('id', clientId);

      if (clientError) {
        alert('La galería se eliminó, pero no se pudo eliminar el cliente.');
        return;
      }

      await loadGalleries();
    }
  });

  // Comprobar si ya hay una sesión abierta
  async function checkSession() {
    if (!supabaseClient) {
      showMessage(loginMsg, 'Falta cargar la conexión con Supabase.');
      return;
    }

    const { data } = await supabaseClient.auth.getSession();

    if (data.session) {
      showPanel(true);
      await loadGalleries();
    } else {
      showPanel(false);
    }
  }

  checkSession();

  supabaseClient.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT') {
      showPanel(false);
    } else if (session) {
      showPanel(true);
      loadGalleries();
    }
  });

    // Botón para cerrar sesión del administrador
  const logout = document.createElement('button');

  logout.type = 'button';
  logout.className = 'btn alt';
  logout.textContent = 'Cerrar sesión';
  logout.style.marginTop = '20px';

  logout.onclick = async () => {
    logout.disabled = true;
    logout.textContent = 'Cerrando sesión...';

    const { error } = await supabaseClient.auth.signOut();

    if (error) {
      alert('No se pudo cerrar la sesión. Inténtalo nuevamente.');
      logout.disabled = false;
      logout.textContent = 'Cerrar sesión';
      return;
    }

    showPanel(false);
    logout.disabled = false;
    logout.textContent = 'Cerrar sesión';
  };

  // Colocar el botón dentro del panel de administración
  if (section) {
    section.appendChild(logout);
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
    const button = accessForm.querySelector('button[type="submit"]');

    if (!supabaseClient) {
      showMessage(msg, 'No se pudo conectar con el servidor. Inténtalo más tarde.');
      return;
    }

    const code = codeInput.value.trim().toUpperCase();

    if (!/^RP-[A-HJ-NP-Z2-9]{6}$/.test(code)) {
      showMessage(msg, 'Escribe un código válido. Ejemplo: RP-7K4M2Q');
      return;
    }

    if (button) button.disabled = true;
    showMessage(msg, 'Buscando tu galería. Espera un momento...');

    try {
      const { data, error } = await supabaseClient.functions.invoke(
        'ver-galeria',
        {
          body: { code }
        }
      );

      if (error) {
        console.error('Error al consultar la galería:', error);
        throw new Error(
          data?.error || 'No se pudo abrir la galería. Comprueba el código e inténtalo nuevamente.'
        );
      }

      if (!data || !Array.isArray(data.images)) {
        throw new Error('El servidor no devolvió una galería válida.');
      }

      sessionStorage.setItem('rp_client_gallery', JSON.stringify(data));

      showMessage(msg, '¡Código correcto! Abriendo tu galería...');

      window.location.href = 'cliente.html';

    } catch (error) {
      console.error(error);
      showMessage(msg, error.message || 'Ocurrió un error. Inténtalo nuevamente.');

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
    if (title) title.textContent = 'Galería no disponible';
    if (subtitle) subtitle.textContent = message;
    photosHost.innerHTML = '';

    if (downloadAll) downloadAll.hidden = true;
  }

  try {
    const saved = sessionStorage.getItem('rp_client_gallery');
    gallery = saved ? JSON.parse(saved) : null;
  } catch (error) {
    gallery = null;
  }

  // Preparar animaciones al desplazarse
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

  // Nombre seguro para descargar
  function cleanFilename(name) {
    let filename = String(name || 'fotografia')
      .split(/[\\/]/)
      .pop()
      .replace(/[<>:"|?*\u0000-\u001F]/g, '_')
      .trim();

    return filename || 'fotografia';
  }

  // Descargar una fotografía realmente
  async function downloadPhoto(photo) {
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

    setTimeout(() => URL.revokeObjectURL(objectUrl), 3000);
  }

  // Abrir fotografía ampliada
  function openLightbox(index) {
    if (!gallery || !gallery.images.length || !lightbox) return;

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

  // Cerrar fotografía ampliada
  function closeLightbox() {
    if (!lightbox) return;

    lightbox.classList.remove('open');
    lightbox.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
  }

  // Fotografía anterior
  function previousPhoto() {
    if (!gallery || gallery.images.length <= 1) return;

    currentIndex =
      (currentIndex - 1 + gallery.images.length) %
      gallery.images.length;

    openLightbox(currentIndex);
  }

  // Fotografía siguiente
  function nextPhoto() {
    if (!gallery || gallery.images.length <= 1) return;

    currentIndex =
      (currentIndex + 1) % gallery.images.length;

    openLightbox(currentIndex);
  }

  // Eventos de la ventana ampliada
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
    if (!lightbox || !lightbox.classList.contains('open')) return;

    if (event.key === 'Escape') closeLightbox();
    if (event.key === 'ArrowLeft') previousPhoto();
    if (event.key === 'ArrowRight') nextPhoto();
  });

  // Descargar desde la fotografía ampliada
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
        alert('No se pudo descargar la fotografía. Inténtalo nuevamente.');
        lightboxDownload.textContent = 'Descargar fotografía';
      } finally {
        lightboxDownload.disabled = false;
      }
    });
  }

  // Comprobar que existe una galería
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
        `${gallery.images.length} fotografías · Código ${gallery.code}`;
    }

    if (!gallery.images.length) {
      photosHost.innerHTML =
        '<div class="empty">Todavía no hay fotografías en esta galería.</div>';

      if (downloadAll) downloadAll.hidden = true;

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

        // Botón para descargar individualmente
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
            alert('No se pudo descargar esta fotografía. Inténtalo nuevamente.');
            downloadButton.textContent = 'Descargar fotografía';
          } finally {
            downloadButton.disabled = false;
          }
        });

        card.appendChild(image);
        card.appendChild(downloadButton);
        photosHost.appendChild(card);
      });

      // Animación cuando las fotografías aparecen al desplazarse
      const cards = photosHost.querySelectorAll('.photo-card');

      if ('IntersectionObserver' in window) {
        const observer = new IntersectionObserver((entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.add('visible');
              observer.unobserve(entry.target);
            }
          });
        }, {
          threshold: 0.12
        });

        cards.forEach((card) => observer.observe(card));

      } else {
        cards.forEach((card) => card.classList.add('visible'));
      }

      // Descargar todas las fotografías
      if (downloadAll) {
        downloadAll.hidden = false;

        downloadAll.addEventListener('click', async () => {
          downloadAll.disabled = true;

          try {
            for (let i = 0; i < gallery.images.length; i++) {
              downloadAll.textContent =
                `Descargando ${i + 1} de ${gallery.images.length}...`;

              await downloadPhoto(gallery.images[i]);

              await new Promise(resolve => setTimeout(resolve, 500));
            }

            downloadAll.textContent = '¡Descargas preparadas!';

            setTimeout(() => {
              downloadAll.textContent = 'Descargar todas las fotos';
            }, 2500);

          } catch (error) {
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
