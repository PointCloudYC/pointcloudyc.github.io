// Orthographic projection of land sampled from Natural Earth (public domain).
// Each land row in globe.json is a latitude followed by its on-land longitudes.
// Region markers use representative map positions, never visitor coordinates.
const RAD = Math.PI / 180;
const RADIUS = 124;

function point(lat, lon) {
  const r = Math.cos(lat * RAD);
  return [r * Math.sin(lon * RAD), Math.sin(lat * RAD), r * Math.cos(lon * RAD)];
}

export async function createGlobe(section) {
  const canvas = section.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  const response = await fetch('static/data/globe.json');
  if (!response.ok) throw new Error('Map unavailable');
  const { land, regions } = await response.json();
  const points = land.flatMap(([lat, ...lons]) => lons.map(lon => point(lat, lon)));
  const grid = [];
  for (let lat = -60; lat <= 60; lat += 30) {
    grid.push(Array.from({ length: 181 }, (_, i) => point(lat, i * 2)));
  }
  for (let lon = 0; lon < 360; lon += 30) {
    grid.push(Array.from({ length: 91 }, (_, i) => point(i * 2 - 90, lon)));
  }

  const spin = section.querySelector('#visitor-spin');
  const label = section.querySelector('.visitor-label');
  const names = typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames('en', { type: 'region' }) : null;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let spinning = !motion.matches;
  let visible = true;
  let longitude = 105, latitude = 22;
  let markers = [], selected = null, drag = null;
  let frame = 0, lastTime = 0;
  canvas.width = canvas.height = 528;
  ctx.setTransform(2, 0, 0, 2, 264, 264);
  const ocean = ctx.createRadialGradient(-44, -54, 12, 0, 0, RADIUS);
  ocean.addColorStop(0, '#f7faf6');
  ocean.addColorStop(0.8, '#e2eeea');
  ocean.addColorStop(1, '#c3dcd8');

  function circle(x, y, radius) {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  function draw() {
    const sinLon = Math.sin(longitude * RAD), cosLon = Math.cos(longitude * RAD);
    const sinLat = Math.sin(latitude * RAD), cosLat = Math.cos(latitude * RAD);
    let x, y, depth;
    function project([east, north, front]) {
      const z = east * sinLon + front * cosLon;
      depth = north * sinLat + z * cosLat;
      if (depth <= 0) return false;
      x = RADIUS * (east * cosLon - front * sinLon);
      y = RADIUS * (z * sinLat - north * cosLat);
      return true;
    }

    ctx.clearRect(-132, -132, 264, 264);
    ctx.fillStyle = ocean;
    circle(0, 0, RADIUS);
    ctx.strokeStyle = 'rgba(31,92,96,.22)';
    ctx.lineWidth = 0.65;
    ctx.stroke();
    ctx.beginPath();
    for (const line of grid) {
      let pen = false;
      for (const p of line) {
        if (!project(p)) {
          pen = false;
          continue;
        }
        if (pen) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
        pen = true;
      }
    }
    ctx.stroke();

    ctx.fillStyle = '#1f5c60';
    ctx.beginPath();
    for (const p of points) {
      if (!project(p)) continue;
      const size = 0.45 + depth * 0.87;
      ctx.moveTo(x + size, y);
      ctx.arc(x, y, size, 0, Math.PI * 2);
    }
    ctx.fill();

    for (const marker of markers) {
      marker.visible = false;
      if (!project(marker.position)) continue;
      marker.visible = true;
      marker.x = x;
      marker.y = y;
      const radius = 4.5;
      ctx.fillStyle = 'rgba(181,84,31,.25)';
      circle(x, y, radius + 3);
      ctx.fillStyle = '#fff';
      circle(x, y, radius + 1.3);
      ctx.fillStyle = '#b5541f';
      circle(x, y, radius);
      if (marker.code === selected) {
        ctx.beginPath();
        ctx.arc(x, y, radius + 5, 0, 2 * Math.PI);
        ctx.strokeStyle = '#b5541f';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
  }

  function tick(time) {
    if (time - lastTime >= 40) {
      longitude = (longitude + Math.min(time - lastTime, 100) * 0.004) % 360;
      lastTime = time;
      draw();
    }
    frame = requestAnimationFrame(tick);
  }

  function updateSpin() {
    cancelAnimationFrame(frame);
    spin.title = spinning ? 'Pause rotation' : 'Start rotation';
    spin.setAttribute('aria-label', spin.title);
    spin.classList.toggle('paused', !spinning);
    if (spinning && visible && !document.hidden) {
      lastTime = performance.now();
      frame = requestAnimationFrame(tick);
    }
  }

  function move(rotate) {
    selected = null;
    label.hidden = true;
    spinning = rotate;
    updateSpin();
    draw();
  }

  function center(code) {
    [latitude, longitude] = regions[code];
    selected = code;
    label.textContent = names?.of(code) || code;
    label.hidden = false;
    spinning = false;
    updateSpin();
    draw();
  }

  canvas.addEventListener('keydown', event => {
    if (event.key === 'Escape') return move(false);
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const step = event.key === 'ArrowRight' ? 1 : -1;
    if (!markers.length) {
      longitude += 20 * step;
      return move(false);
    }
    const index = markers.findIndex(marker => marker.code === selected);
    const next = index < 0 && step < 0 ? -1 : index + step;
    center(markers[(next + markers.length) % markers.length].code);
  });

  spin.addEventListener('click', () => move(!spinning));
  motion.addEventListener('change', () => {
    if (motion.matches) move(false);
  });
  document.addEventListener('visibilitychange', updateSpin);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(entries => {
      visible = entries[0].isIntersecting;
      updateSpin();
    }).observe(canvas);
  }

  function markerAt(event) {
    const box = canvas.getBoundingClientRect();
    const scale = 264 / box.width;
    const x = (event.clientX - box.left) * scale - 132;
    const y = (event.clientY - box.top) * scale - 132;
    let closest, distance = event.pointerType === 'touch' ? 16 : 10;
    for (const marker of markers) {
      if (!marker.visible) continue;
      const d = Math.hypot(x - marker.x, y - marker.y);
      if (d < distance) {
        closest = marker;
        distance = d;
      }
    }
    return closest;
  }

  canvas.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    canvas.setPointerCapture(event.pointerId);
    drag = { x: event.clientX, y: event.clientY, longitude, latitude, id: event.pointerId };
    move(false);
  });
  canvas.addEventListener('pointermove', event => {
    if (!drag) {
      canvas.style.cursor = markerAt(event) ? 'pointer' : '';
      return;
    }
    if (drag.id !== event.pointerId) return;
    if (Math.hypot(drag.x - event.clientX, drag.y - event.clientY) > 4) drag.moved = true;
    const scale = 135 / canvas.clientWidth;
    longitude = drag.longitude + (drag.x - event.clientX) * scale;
    latitude = Math.max(-85, Math.min(85, drag.latitude + (event.clientY - drag.y) * scale));
    draw();
  });
  canvas.addEventListener('pointerup', event => {
    if (drag?.id !== event.pointerId || drag.moved) return;
    const marker = markerAt(event);
    if (marker) center(marker.code);
  });
  canvas.addEventListener('lostpointercapture', () => { drag = null; });

  section.querySelector('.visitor-earth').hidden = false;
  draw();
  updateSpin();
  return {
    setPlaces(places) {
      selected = null;
      label.hidden = true;
      markers = places.filter(code => regions[code]).map(code => ({
        code, position: point(...regions[code])
      }));
      draw();
    }
  };
}
