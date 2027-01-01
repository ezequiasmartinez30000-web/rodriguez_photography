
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

// PANEL DE ADMINISTRADOR CON SUPABASE
const createForm = $('#createForm');

if (createForm) {
  const host = $('#clientList');
  const msg = $('#createMsg');
  const section = createForm.closest('.panel');
  const sectionHead = document.querySelector('.sectionhead');
  const notice = document.querySelector('.notice');

  // Ocultar el panel hasta que el administrador inicie sesión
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
    return 'RP-' + Array.from(values, n => chars[n % chars.length]).join('');
  }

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

    if (!window.supabaseClient) {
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

    if (files.some(file => !['image/jpeg', 'image/png', 'image/webp'].includes(file.type))) {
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

      await supabaseClient.from('clientes').delete().eq('id', clientId);
      await loadGalleries();
    }
  });

  // Comprobar si ya hay una sesión abierta
  async function checkSession() {
    if (!window.supabaseClient) {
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

// Las páginas de acceso y cliente se conectarán en el siguiente paso.
// Por ahora no consultan las galerías nuevas de Supabase.
const accessForm = $('#accessForm');
if (accessForm) {
  accessForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const msg = $('#accessMsg');
    if (msg) msg.textContent =
      'Estamos preparando el acceso privado. Vuelve pronto.';
  });
}

const photosHost = $('#clientPhotos');
if (photosHost && !createForm) {
  photosHost.innerHTML =
    '<p class="muted">Estamos preparando la conexión de tu galería privada.</p>';
}
