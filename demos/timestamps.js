// Keep timestamps readable when JavaScript is unavailable.
for (const section of document.querySelectorAll('section')) {
  const video = section.querySelector('video');
  let requestedTime = 0;
  video.addEventListener('loadedmetadata', () => {
    if (requestedTime) video.currentTime = requestedTime;
    requestedTime = 0;
  });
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
      const time = minutes * 60 + seconds;
      if (video.readyState === HTMLMediaElement.HAVE_NOTHING) {
        requestedTime = time;
        video.preload = 'auto';
        if (video.networkState !== HTMLMediaElement.NETWORK_LOADING) video.load();
      } else {
        video.currentTime = time;
      }
      video.focus({ preventScroll: true });
      video.scrollIntoView({ block: 'nearest' });
    });
    label.replaceWith(button);
  }
}
