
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

  const logout = document.createElement('button');
  logout.type = 'button';
  logout.className = 'btn alt';
  logout.textContent = 'Cerrar sesión';
  logout.style.marginTop = '15px';

  logout.onclick = async () => {
    await supabaseClient.auth.signOut();
    showPanel(false);
  };

  loginBox.appendChild(logout);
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

  function showGalleryError(message) {
    if (title) title.textContent = 'Galería no disponible';
    if (subtitle) subtitle.textContent = message;
    photosHost.innerHTML = '';

    if (downloadAll) downloadAll.hidden = true;
  }

  let gallery;

  try {
    const saved = sessionStorage.getItem('rp_client_gallery');
    gallery = saved ? JSON.parse(saved) : null;
  } catch (error) {
    gallery = null;
  }

  if (!gallery || !Array.isArray(gallery.images)) {
    showGalleryError('Vuelve a la página de acceso e introduce tu código.');
  } else {
    if (title) title.textContent = gallery.name || 'Tu galería privada';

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
      photosHost.style.display = 'grid';
      photosHost.style.gridTemplateColumns =
        'repeat(auto-fill, minmax(220px, 1fr))';
      photosHost.style.gap = '18px';

      gallery.images.forEach((photo, index) => {
        const card = document.createElement('div');
        card.className = 'client-photo';
        card.style.overflow = 'hidden';
        card.style.borderRadius = '12px';

        const image = document.createElement('img');
        image.src = photo.url;
        image.alt = photo.name || `Fotografía ${index + 1}`;
        image.loading = 'lazy';
        image.style.width = '100%';
        image.style.height = '230px';
        image.style.objectFit = 'cover';
        image.style.display = 'block';

        const info = document.createElement('div');
        info.style.padding = '12px';

        const filename = document.createElement('p');
        filename.textContent = photo.name || `Fotografía ${index + 1}`;
        filename.style.overflowWrap = 'anywhere';

        const download = document.createElement('a');
        download.href = photo.url;
        download.target = '_blank';
        download.rel = 'noopener';
        download.className = 'btn alt';
        download.textContent = 'Descargar fotografía';
        download.style.display = 'inline-block';
        download.style.textDecoration = 'none';

        info.appendChild(filename);
        info.appendChild(download);
        card.appendChild(image);
        card.appendChild(info);
        photosHost.appendChild(card);
      });

      // Descargar todas las fotografías
      if (downloadAll) {
        downloadAll.hidden = false;

        downloadAll.addEventListener('click', async () => {
          downloadAll.disabled = true;
          downloadAll.textContent = 'Preparando descargas...';

          try {
            for (const photo of gallery.images) {
              const link = document.createElement('a');
              link.href = photo.url;
              link.target = '_blank';
              link.rel = 'noopener';
              link.download = photo.name || 'fotografia';
              document.body.appendChild(link);
              link.click();
              link.remove();

              await new Promise(resolve => setTimeout(resolve, 700));
            }
          } finally {
            downloadAll.disabled = false;
            downloadAll.textContent = 'Descargar todas las fotos';
          }
        });
      }
    }
  }
}
