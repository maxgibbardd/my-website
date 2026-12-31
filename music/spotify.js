/*
 * spotify.js: plays the top songs through Spotify's own embed player.
 *
 *   var sp = SpotifyPlayer(box, function (e) { ... });
 *   sp.warm();  sp.play(trackId, fromTheStart, otherIds);  sp.pause();  sp.seek(0.5);
 *   e.type: 'state'   sp.state is now 'loading', 'ready' or 'blocked'
 *           'waiting', 'playing', 'paused', 'ended' or 'refused', with e.id and e.at (0 to 1)
 *
 * Spotify answers late, sometimes about something asked for a moment ago. So this keeps
 * the last request and checks every update against it. One about another song, or from
 * before a jump, is dropped. One that disagrees gets time to catch up, then the request is
 * made again. Only after that does it count as someone using Spotify's own buttons.
 *
 * Some songs won't play in the embed (README.md, "When a song won't play"). A song's other
 * IDs are tried in turn. If none works it's 'refused', and the next request is refused at
 * once; the one after that tries again.
 */
window.SpotifyPlayer = function (box, onChange) {
  'use strict';
  var LAG = 2500,
    TRIES = 2;
  var me = { state: 'idle', length: 0, id: null },
    ctl = null,
    api = null,
    making = false;
  // The song's IDs, the one in use, whether this browser lets us start anything, and songs
  // that wouldn't play.
  var list = [],
    nth = 0,
    everPlayed = false,
    dead = {};
  // The song in the player, every song it has had, and whether it should be playing.
  var loaded = null,
    known = {},
    go = false;
  // The last request, and whether Spotify has done it yet.
  var asked = 0,
    agreed = false,
    tries = 0,
    timer = 0;
  var going = false,
    begun = false,
    last = 0,
    expect = null;

  function set(s) {
    me.state = s;
    onChange({ type: 'state', state: s });
  }
  function say(type, at) {
    onChange({ type: type, id: me.id, at: at });
  }
  function ask() {
    asked = performance.now();
    agreed = false;
    tries = 0;
    later();
  }
  function later() {
    clearTimeout(timer);
    timer = setTimeout(check, LAG);
  }
  function check() {
    if (!ctl || going === go) return;
    // Try another version of the song.
    if (go && !agreed && !begun && tries >= 1 && nth < list.length - 1) {
      nth++;
      load();
      ask();
      return;
    }
    if (!agreed && tries < TRIES) {
      tries++;
      ctl[go ? 'resume' : 'pause']();
      later();
      return;
    }
    var refused = go && !agreed;
    if (refused && everPlayed && !begun) dead[me.id] = true;
    go = going;
    agreed = true;
    say(refused ? 'refused' : go ? 'playing' : 'paused', me.length ? last / me.length : 0);
  }
  function fromStart() {
    begun = false;
    last = 0;
    expect = { at: 0, until: performance.now() + 6000 };
  }

  function update(d) {
    if (!d.duration || !me.id) return;
    var now = performance.now(),
      id = (d.playingURI || '').split(':').pop();
    if (id && id !== list[nth] && known[id]) return; // about another song
    if (expect && now < expect.until && Math.abs(d.position - expect.at) > 5000) return; // from before the jump
    if (expect && now >= expect.until) expect = null;
    me.length = d.duration;
    going = !d.isPaused;
    var over =
      begun && go && !going && (d.position >= d.duration - 400 || (d.position === 0 && last > d.duration - 5000));
    if (going && !d.isBuffering && d.position > 0) begun = everPlayed = true;
    last = d.position;
    // Said once a song.
    if (over) {
      go = begun = false;
      clearTimeout(timer);
      say('ended', 1);
      return;
    }
    // It disagrees with the last request. Either it's still catching up, or someone used
    // Spotify's own buttons.
    if (going !== go) {
      if (now - asked < LAG || !agreed) return;
      go = going;
    }
    if (!going || (!d.isBuffering && d.position > 0)) agreed = true;
    say(!going ? 'paused' : d.isBuffering || !d.position ? 'waiting' : 'playing', d.position / d.duration);
  }

  function load() {
    loaded = list[nth];
    known[loaded] = true;
    me.length = 0;
    going = false;
    fromStart();
    ctl.loadUri('spotify:track:' + loaded);
    if (go) ctl.play();
  }
  function make() {
    if (making) return;
    making = true;
    var slot = document.createElement('div'),
      first = list[nth];
    box.append(slot);
    known[first] = true;
    api.createController(slot, { uri: 'spotify:track:' + first, width: '100%', height: 80 }, function (c) {
      ctl = c;
      loaded = first;
      set('ready');
      c.addListener('playback_update', function (e) {
        update(e.data || {});
      });
      c.addListener('ready', function () {
        if (go && !begun) c.play();
      });
      if (loaded !== list[nth]) load();
      else {
        fromStart();
        if (go) c.play();
      }
      ask();
    });
  }

  me.warm = function () {
    if (me.state !== 'idle') return;
    set('loading');
    window.onSpotifyIframeApiReady = function (a) {
      api = a;
      clearTimeout(t);
      if (me.id) make();
    };
    var s = document.createElement('script'),
      t = setTimeout(fail, 8000);
    function fail() {
      clearTimeout(t);
      if (!api) set('blocked');
    }
    s.src = 'https://open.spotify.com/embed/iframe-api/v1';
    s.async = true;
    s.onerror = fail;
    document.body.append(s);
  };
  me.play = function (id, start, also) {
    me.warm();
    if (me.state === 'blocked') return false;
    if (dead[id]) {
      delete dead[id];
      me.pause();
      return false;
    }
    go = true;
    if (me.id !== id) {
      list = [id].concat(also || []);
      nth = 0;
    }
    me.id = id;
    if (!ctl) {
      if (api) make();
      return true;
    }
    if (loaded !== list[nth]) load();
    else if (start) {
      fromStart();
      ctl.seek(0);
      ctl.resume();
    } else ctl.resume();
    ask();
    return true;
  };
  me.pause = function () {
    if (!go) return;
    go = false;
    if (ctl) {
      ctl.pause();
      ask();
    }
  };
  me.seek = function (k) {
    if (!ctl || !me.length || loaded !== list[nth]) return false;
    last = k * me.length;
    expect = { at: last, until: performance.now() + LAG };
    ctl.seek(Math.round(last / 1000));
    return true;
  };
  return me;
};
