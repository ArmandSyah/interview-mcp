// Without JavaScript the transcript still shows each time.
for (const section of document.querySelectorAll('section')) {
  const video = section.querySelector('video');
  let requestedTime;
  let loading = false;
  async function seek() {
    if (requestedTime === undefined || loading) return;
    if (!video.readyState) {
      video.preload = 'auto';
      if (video.networkState !== HTMLMediaElement.NETWORK_LOADING) video.load();
      return;
    }
    // A static server without byte ranges can report a seekable duration of zero.
    if (!video.currentSrc.startsWith('blob:') && requestedTime > 0 &&
        (!video.seekable.length || !video.seekable.end(0))) {
      loading = true;
      try {
        const response = await fetch(video.currentSrc);
        if (!response.ok) throw new Error('Video unavailable');
        video.src = URL.createObjectURL(await response.blob());
        video.load();
      } catch {
        requestedTime = undefined;
        section.querySelector('figcaption a').focus();
      } finally {
        loading = false;
      }
      return;
    }
    video.currentTime = requestedTime;
    requestedTime = undefined;
  }
  video.addEventListener('loadedmetadata', seek);
  for (const label of section.querySelectorAll('details li > strong:first-child')) {
    const stamp = label.textContent;
    const [minutes, seconds] = stamp.split(':').map(Number);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'time-link';
    button.textContent = stamp;
    button.setAttribute('aria-label', 'Pause at ' + stamp);
    button.addEventListener('click', () => {
      video.pause();
      requestedTime = minutes * 60 + seconds;
      seek();
      video.focus({ preventScroll: true });
      video.scrollIntoView({ block: 'nearest' });
    });
    label.replaceWith(button);
  }
}
