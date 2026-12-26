/*
 * spotify.js: plays the top songs through Spotify's own embed player.
 *
 * Spotify streams the music and its player stays visible on the page; nothing
 * is hosted here. Its script is only fetched once someone reaches for a song.
 * Visitors signed in to Spotify may hear whole songs, others hear a preview.
 *
 *   var sp = SpotifyPlayer(box, function (state) { ... });
 *   sp.warm(); sp.play(trackId); sp.pause(); sp.seek(0.5);
 *   sp.state: 'idle' | 'loading' | 'ready' | 'blocked'
 */
window.SpotifyPlayer = function (box, onChange) {
  'use strict';
  var me = { state: 'idle', length: 0, id: null }, ctl = null, api = null, want = null, begun = false, running = false;

  function set(s) { me.state = s; onChange({ type: 'state', state: s }); }
  function make() {
    var slot = document.createElement('div'); box.append(slot);
    api.createController(slot, { uri: 'spotify:track:' + want, width: '100%', height: 80 }, function (c) {
      ctl = c; me.id = want; set('ready');
      c.addListener('playback_update', function (e) {
        var d = e.data || {}; if (!d.duration) return;
        me.length = d.duration;
        var ended = begun && d.isPaused && (d.position >= d.duration - 400 || d.position === 0);
        if (!d.isPaused && !d.isBuffering && d.position > 0) begun = true;
        if (ended) begun = false;          // say it once, before anything reacts to it
        running = !d.isPaused;
        onChange({ type: ended ? 'ended' : 'time', at: d.position / d.duration, paused: !!d.isPaused, waiting: !!d.isBuffering });
      });
      c.addListener('ready', function () { if (want && !paused && !begun) { running = true; c.play(); } });
      if (want && !paused) { running = true; c.play(); }
    });
  }
  var paused = true;

  me.warm = function () {
    if (me.state !== 'idle') return;
    set('loading');
    window.onSpotifyIframeApiReady = function (a) { api = a; clearTimeout(t); if (want) make(); };
    var s = document.createElement('script'), t = setTimeout(fail, 8000);
    function fail() { clearTimeout(t); if (!api) set('blocked'); }
    s.src = 'https://open.spotify.com/embed/iframe-api/v1'; s.async = true; s.onerror = fail; document.body.append(s);
  };
  me.play = function (id) {
    me.warm(); if (me.state === 'blocked') return false;
    paused = false; want = id;
    if (!ctl) { if (api && !box.firstChild) make(); return true; }
    running = true;
    if (me.id !== id) { me.id = id; begun = false; me.length = 0; ctl.loadUri('spotify:track:' + id); ctl.play(); } else ctl.resume();
    return true;
  };
  me.pause = function () { paused = true; if (ctl && running) { running = false; ctl.pause(); } };
  me.seek = function (k) { if (ctl && me.length) ctl.seek(Math.round(k * me.length / 1000)); };
  return me;
};
