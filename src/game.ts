export const game = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />
<meta name="theme-color" content="#2e2038" />
<title>Hanoi Tower</title>
<style>
  html, body { margin: 0; padding: 0; width: 100%; height: 100%; background: #2e2038; overflow: hidden; touch-action: none; -webkit-user-select: none; user-select: none; -webkit-tap-highlight-color: transparent; }
  #game { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; }
  #game canvas { display: block; }
  .err { color: #f0e2ff; font-family: Verdana, sans-serif; text-align: center; padding-top: 38vh; font-size: 16px; line-height: 1.7; }
</style>
</head>
<body>
<div id="game"></div>
<script src="https://cdn.jsdelivr.net/npm/phaser@3.80.1/dist/phaser.min.js"></script>
<script>
"use strict";
/* ============================================================
   HANOI TOWER - tap a peg to lift its top disk, tap another
   peg to drop it. Never stack a big disk on a small one.
   Move the whole tower to the right peg. 5 disks, par 31.
   ============================================================ */
(function () {

  var W = 450, H = 800;
  var FONT = '"Arial Rounded MT Bold","Segoe UI",Verdana,Arial,sans-serif';
  var LS_KEY = 'hanoitower_best';

  var CFG = {
    disks: 5, pegXs: [90, 225, 360], baseY: 620, slotH: 34,
    rodH: 230, liftY: 330
  };

  var DISK_COLORS = [0xef476f, 0xff9770, 0xffd166, 0x06d6a0, 0x4cc9f0];

  function loadBest() {
    try { var v = parseInt(localStorage.getItem(LS_KEY) || '0', 10); return (Number.isFinite(v) && v > 0) ? v : 0; }
    catch (e) { return 0; }
  }
  function saveBest(v) { try { localStorage.setItem(LS_KEY, String(v)); } catch (e) {} }

  var SFX = function () { this.ctx = null; };
  SFX.prototype.unlock = function () {
    try {
      if (!this.ctx) { var AC = window.AudioContext || window.webkitAudioContext; if (AC) this.ctx = new AC(); }
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(function () {});
    } catch (e) { this.ctx = null; }
  };
  SFX.prototype.ok = function () { return this.ctx && this.ctx.state === 'running'; };
  SFX.prototype.tone = function (f, d, type, v, slide, delay) {
    if (!this.ok()) return;
    var t0 = this.ctx.currentTime + (delay || 0);
    var o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, slide), t0 + d);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(v || 0.22, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    o.connect(g); g.connect(this.ctx.destination);
    o.start(t0); o.stop(t0 + d + 0.05);
  };
  SFX.prototype.click = function () { this.tone(700, 0.05, 'sine', 0.16); };
  SFX.prototype.lift = function () { this.tone(400, 0.1, 'triangle', 0.18, 560); };
  SFX.prototype.drop = function () { this.tone(200, 0.1, 'triangle', 0.3, 130); };
  SFX.prototype.reject = function () { this.tone(170, 0.14, 'sawtooth', 0.14, 120); };
  SFX.prototype.win = function () { [523, 659, 784, 1047, 1319].forEach(function (f, i) { this.tone(f, 0.22, 'triangle', 0.22, null, i * 0.11); }, this); };

  function makeTextures(scene) {
    var g1 = scene.add.graphics();
    g1.fillStyle(0xffffff, 1); g1.fillCircle(12, 12, 11);
    g1.generateTexture('p_circle', 24, 24); g1.destroy();
    var g2 = scene.add.graphics();
    g2.fillStyle(0xffffff, 1); g2.fillRoundedRect(0, 0, 14, 14, 4);
    g2.generateTexture('p_sq', 14, 14); g2.destroy();
  }

  function makeBg(scene, grad, blobs) {
    var tex = scene.textures.createCanvas('bg', W, H);
    var ctx = tex.getContext();
    var grd = ctx.createLinearGradient(0, 0, 0, H);
    grd.addColorStop(0, grad[0]); grd.addColorStop(0.55, grad[1]); grd.addColorStop(1, grad[2]);
    ctx.fillStyle = grd; ctx.fillRect(0, 0, W, H);
    tex.refresh();
    scene.add.image(0, 0, 'bg').setOrigin(0, 0).setDepth(-100);
    scene.rebuildAmbient = function () {
      if (scene.bgC) scene.bgC.destroy(true);
      scene.bgC = scene.add.container(0, 0).setDepth(-90);
      for (var i = 0; i < blobs.length; i++) {
        var b = blobs[i];
        var img = scene.add.image(b[0], b[1], 'p_circle').setScale(b[2]).setAlpha(b[3]).setTint(b[4]);
        scene.bgC.add(img);
        scene.tweens.add({ targets: img, x: b[0] + 40, y: b[1] - 36, duration: b[5], yoyo: true, repeat: -1, ease: 'Sine.inOut' });
      }
    };
    scene.rebuildAmbient();
  }

  var HanoiTower = new Phaser.Class({
    Extends: Phaser.Scene,
    initialize: function HanoiTower() { Phaser.Scene.call(this, { key: 'game' }); },

    create: function () {
      makeTextures(this);
      makeBg(this, ['#3a2a4e', '#2e2038', '#1a1224'],
        [[90, 170, 15, 0.05, 0xb88fff, 5600], [370, 520, 18, 0.04, 0x8a5ad9, 6600], [200, 730, 12, 0.05, 0xe0c9ff, 5000]]);
      this.sfx = new SFX();
      this.best = loadBest();   // fewest moves
      this.menuC = null; this.overC = null; this.playC = null;
      this.MENU_WORDS = ['HANOI', 'TOWER'];
      this.state = 'menu';
      this.buildHud();
      this.showMenu();
      this.input.on('pointerdown', this.onDown, this);
      // hidden-boot defense: some panes boot the scene while hidden so the
      // loop callback and sys.sceneUpdate stay NOOPs; drive update via the
      // UPDATE event instead so the game can never freeze on a dark canvas
      var self = this;
      this.sys.events.on('update', function (t, d) { self.update(t, d); });
      this.time.delayedCall(1, function () { self.sys.sceneUpdate = function () {}; });
    },

    buildHud: function () {
      this.scoreTxt = this.add.text(W / 2, 62, '', { fontFamily: FONT, fontSize: '44px', fontStyle: 'bold', color: '#ffffff' }).setOrigin(0.5).setDepth(100).setVisible(false);
      this.scoreTxt.setShadow(0, 3, 'rgba(0,0,0,0.35)', 6, true, true);
      this.subTxt = this.add.text(W / 2, 112, '', { fontFamily: FONT, fontSize: '17px', fontStyle: 'bold', color: '#c9a2ff' }).setOrigin(0.5).setDepth(100).setVisible(false);
      this.hintTxt = this.add.text(W / 2, 712, '', { fontFamily: FONT, fontSize: '18px', fontStyle: 'bold', color: '#9a7fc9' }).setOrigin(0.5).setDepth(100).setVisible(false);
    },

    burst: function (x, y, tint, count) {
      var em = this.add.particles(0, 0, 'p_circle', {
        speed: { min: 50, max: 210 }, angle: { min: 0, max: 360 },
        lifespan: { min: 300, max: 560 }, scale: { start: 0.8, end: 0 }, tint: tint, emitting: false
      }).setDepth(140);
      em.explode(count || 12, x, y);
      this.time.delayedCall(800, function () { em.destroy(); });
    },

    showMenu: function () {
      this.clearAll();
      this.state = 'menu';
      this.scoreTxt.setVisible(false); this.subTxt.setVisible(false); this.hintTxt.setVisible(false);
      var c = this.add.container(0, 0).setDepth(60);
      this.menuC = c;
      var words = this.MENU_WORDS, li = 0;
      for (var r = 0; r < words.length; r++) {
        var n = words[r].length, gap = 7;
        var size = Math.min(52, Math.floor((W - 60 - (n - 1) * gap) / n));
        var total = n * size + (n - 1) * gap;
        var x0 = W / 2 - total / 2 + size / 2;
        var yy = 240 + r * (size + 14) - (words.length - 1) * (size + 14) / 2;
        for (var i = 0; i < n; i++) {
          li++;
          var hue = (285 + li * 17) % 360;
          var g = this.add.graphics();
          g.fillStyle(Phaser.Display.Color.HSLToColor(hue / 360, 0.5, 0.52).color, 1);
          g.fillRoundedRect(-size / 2, -size / 2, size, size, 10);
          g.fillStyle(Phaser.Display.Color.HSLToColor(hue / 360, 0.5, 0.66).color, 1);
          g.fillRoundedRect(-size / 2 + 3, -size / 2 + 3, size - 6, size * 0.3, 7);
          g.lineStyle(2, Phaser.Display.Color.HSLToColor(hue / 360, 0.5, 0.32).color, 0.85);
          g.strokeRoundedRect(-size / 2 + 1, -size / 2 + 1, size - 2, size - 2, 10);
          g.setPosition(x0 + i * (size + gap), yy).setScale(0);
          var t = this.add.text(x0 + i * (size + gap), yy, words[r][i], { fontFamily: FONT, fontSize: Math.floor(size * 0.56) + 'px', fontStyle: 'bold', color: '#ffffff' }).setOrigin(0.5).setAlpha(0);
          t.setShadow(0, 3, 'rgba(0,0,0,0.4)', 6, true, true);
          c.add([g, t]);
          this.tweens.add({ targets: g, scale: { from: 0, to: 1 }, duration: 420, delay: 120 + li * 55, ease: 'Back.Out' });
          this.tweens.add({ targets: t, alpha: { from: 0, to: 1 }, duration: 300, delay: 180 + li * 55 });
          this.tweens.add({ targets: [g, t], y: yy - 8, duration: 1000, delay: 1250 + li * 40, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
        }
      }
      // mini tower preview
      var pv = this.add.graphics();
      var widths = [110, 86, 62];
      for (var d = 0; d < 3; d++) {
        var w2 = widths[d];
        pv.fillStyle(DISK_COLORS[d + 2], 1);
        pv.fillRoundedRect(225 - w2 / 2, 430 - (2 - d) * 26, w2, 22, 8);
      }
      pv.fillStyle(0x5a4472, 1);
      pv.fillRect(222, 350, 6, 90);
      pv.fillRoundedRect(140, 436, 170, 12, 5);
      c.add(pv);
      var tag1 = this.add.text(W / 2, 500, 'Move the whole tower to the right peg', { fontFamily: FONT, fontSize: '17px', fontStyle: 'bold', color: '#e0c9ff' }).setOrigin(0.5).setAlpha(0);
      var tag2 = this.add.text(W / 2, 524, 'Big disks never go on small ones - par is 31', { fontFamily: FONT, fontSize: '13px', color: '#9a7fc9' }).setOrigin(0.5).setAlpha(0);
      c.add([tag1, tag2]);
      this.tweens.add({ targets: [tag1, tag2], alpha: { from: 0, to: 1 }, duration: 400, delay: 800 });
      if (this.best > 0) {
        var chip = this.add.graphics();
        chip.fillStyle(0xffffff, 0.1); chip.fillRoundedRect(-100, -21, 200, 42, 21);
        chip.lineStyle(1.5, 0xffffff, 0.22); chip.strokeRoundedRect(-100, -21, 200, 42, 21);
        chip.setPosition(W / 2, 570);
        var bt = this.add.text(W / 2, 570, 'BEST MOVES  ' + this.best, { fontFamily: FONT, fontSize: '16px', fontStyle: 'bold', color: '#ffd166' }).setOrigin(0.5);
        c.add([chip, bt]);
      }
      var tp = this.add.text(W / 2, 636, 'TAP TO PLAY', { fontFamily: FONT, fontSize: '30px', fontStyle: 'bold', color: '#ffffff' }).setOrigin(0.5).setAlpha(0);
      tp.setShadow(0, 3, 'rgba(0,0,0,0.4)', 6, true, true);
      c.add(tp);
      this.tweens.add({ targets: tp, alpha: { from: 0, to: 1 }, duration: 300, delay: 650 });
      this.tweens.add({ targets: tp, scale: 1.07, duration: 620, yoyo: true, repeat: -1, ease: 'Sine.inOut', delay: 950 });
    },

    clearAll: function () {
      if (this.menuC) { this.menuC.destroy(true); this.menuC = null; }
      if (this.overC) { this.overC.destroy(true); this.overC = null; }
      if (this.playC) { this.playC.destroy(true); this.playC = null; }
      this.tweens.killAll();
      this.time.removeAllEvents();
      this.rebuildAmbient();
    },

    startGame: function () {
      this.clearAll();
      this.state = 'play';
      this.moves = 0;
      this.lifted = null;          // {disk, fromPeg}
      this.busy = false;
      this.playC = this.add.container(0, 0).setDepth(5);
      // pegs board
      var bg2 = this.add.graphics();
      bg2.fillStyle(0x3a2a4e, 1);
      bg2.fillRoundedRect(30, CFG.baseY, W - 60, 26, 10);
      bg2.lineStyle(3, 0x5a4472, 1);
      bg2.strokeRoundedRect(30, CFG.baseY, W - 60, 26, 10);
      this.playC.add(bg2);
      this.pegGs = [];
      for (var p = 0; p < 3; p++) {
        var rod = this.add.graphics();
        rod.fillStyle(0x000000, 0.3); rod.fillRoundedRect(CFG.pegXs[p] - 7, CFG.baseY - CFG.rodH + 4, 14, CFG.rodH, 7);
        rod.fillStyle(0x5a4472, 1); rod.fillRoundedRect(CFG.pegXs[p] - 6, CFG.baseY - CFG.rodH, 12, CFG.rodH, 6);
        rod.fillStyle(0x8a6ab0, 1); rod.fillCircle(CFG.pegXs[p], CFG.baseY - CFG.rodH, 9);
        this.playC.add(rod);
        this.pegGs.push(rod);
      }
      // disks: index 0 = biggest
      this.pegs = [[], [], []];
      this.diskObjs = [];
      for (var d = CFG.disks - 1; d >= 0; d--) {
        this.pegs[0].push(d);
        var w2 = 160 - d * 26;
        var g = this.add.graphics();
        var col = DISK_COLORS[d];
        g.fillStyle(0x000000, 0.3); g.fillRoundedRect(-w2 / 2, -13, w2, 30, 13);
        g.fillStyle(col, 1); g.fillRoundedRect(-w2 / 2, -15, w2, 30, 14);
        g.fillStyle(0xffffff, 0.3); g.fillRoundedRect(-w2 / 2 + 5, -13, w2 - 10, 9, 5);
        g.lineStyle(2.5, 0x22223a, 0.4); g.strokeRoundedRect(-w2 / 2, -15, w2, 30, 14);
        g.setPosition(CFG.pegXs[0], 0).setDepth(15 + d);
        this.playC.add(g);
        this.diskObjs[d] = g;
      }
      this.layout();
      this.scoreTxt.setVisible(true); this.subTxt.setVisible(true); this.hintTxt.setVisible(true);
      this.updateHud();
      this.sfx.tone(440, 0.12, 'triangle', 0.22, 660);
    },

    diskW: function (d) { return 160 - d * 26; },

    layout: function () {
      for (var p = 0; p < 3; p++) {
        for (var k = 0; k < this.pegs[p].length; k++) {
          var d = this.pegs[p][k];
          var y = CFG.baseY - 16 - k * CFG.slotH;
          this.diskObjs[d].x = CFG.pegXs[p];
          this.diskObjs[d].y = y;
        }
      }
      if (this.lifted) {
        this.diskObjs[this.lifted.disk].y = CFG.liftY;
      }
    },

    pegAt: function (p) {
      var best = -1, bestD = 1e9;
      for (var i = 0; i < 3; i++) {
        var d = Math.abs(p.x - CFG.pegXs[i]);
        if (d < bestD) { bestD = d; best = i; }
      }
      return bestD <= 130 ? best : -1;
    },

    onDown: function (p) {
      this.sfx.unlock();
      if (this.state === 'menu') { this.startGame(); return; }
      if (this.state !== 'play' || this.busy) return;
      var peg = this.pegAt(p);
      if (peg < 0) return;
      this.tapPeg(peg);
    },

    tapPeg: function (peg) {
      var self = this;
      if (this.lifted === null) {
        if (!this.pegs[peg].length) { this.sfx.reject(); return; }
        var d = this.pegs[peg].pop();
        this.lifted = { disk: d, fromPeg: peg };
        this.busy = true;
        this.sfx.lift();
        var g = this.diskObjs[d];
        this.tweens.add({
          targets: g, y: CFG.liftY, duration: 220, ease: 'Quad.out',
          onComplete: function () { self.busy = false; self.flashHint(); }
        });
        this.updateHud();
        return;
      }
      if (peg === this.lifted.fromPeg) {
        // put back
        var d2 = this.lifted.disk;
        this.pegs[peg].push(d2);
        this.lifted = null;
        this.busy = true;
        var g2 = this.diskObjs[d2];
        var y2 = CFG.baseY - 16 - (this.pegs[peg].length - 1) * CFG.slotH;
        this.tweens.add({ targets: g2, y: y2, duration: 220, ease: 'Quad.out', onComplete: function () { self.busy = false; } });
        this.sfx.drop();
        return;
      }
      var d3 = this.lifted.disk;
      var top = this.pegs[peg][this.pegs[peg].length - 1];
      if (top !== undefined && top < d3) {
        // big on small - rejected
        this.sfx.reject();
        var g3 = this.diskObjs[d3];
        this.tweens.add({ targets: g3, x: CFG.pegXs[peg], duration: 140, yoyo: true, repeat: 1 });
        this.popText(CFG.pegXs[peg], CFG.liftY - 40, 'TOO BIG!', '#ef476f', 20);
        return;
      }
      // valid move
      this.busy = true;
      this.moves++;
      var g4 = this.diskObjs[d3];
      this.tweens.add({
        targets: g4, x: CFG.pegXs[peg], duration: 200, ease: 'Quad.inOut',
        onComplete: function () {
          var y4 = CFG.baseY - 16 - self.pegs[peg].length * CFG.slotH;
          self.tweens.add({
            targets: g4, y: y4, duration: 200, ease: 'Quad.in',
            onComplete: function () {
              self.pegs[peg].push(d3);
              self.lifted = null;
              self.busy = false;
              self.sfx.drop();
              self.updateHud();
              if (self.pegs[2].length === CFG.disks) self.winGame();
            }
          });
        }
      });
    },

    flashHint: function () {
      this.hintTxt.setText('Tap another peg to drop - same peg to put it back');
      var self = this;
      this.time.delayedCall(1600, function () { if (self.state === 'play') self.hintTxt.setText('Lift a disk, then tap its destination'); });
    },

    popText: function (x, y, str, color, size) {
      var t = this.add.text(x, y, str, { fontFamily: FONT, fontSize: (size || 20) + 'px', fontStyle: 'bold', color: color || '#ffffff' }).setOrigin(0.5).setDepth(150);
      t.setShadow(0, 3, 'rgba(0,0,0,0.4)', 6, true, true);
      this.tweens.add({ targets: t, y: y - 40, alpha: { from: 1, to: 0 }, duration: 700, ease: 'Cubic.out', onComplete: function () { t.destroy(); } });
    },

    updateHud: function () {
      this.scoreTxt.setText('MOVES  ' + this.moves);
      this.subTxt.setText('PAR 31   ' + (this.best > 0 ? 'BEST ' + this.best : 'bring all 5 disks to the right peg'));
      this.hintTxt.setText('Lift a disk, then tap its destination');
    },

    winGame: function () {
      var self = this;
      this.state = 'won';
      if (this.best === 0 || this.moves < this.best) { this.best = this.moves; saveBest(this.best); }
      this.sfx.win();
      var stars = this.moves <= 31 ? 3 : (this.moves <= 45 ? 2 : 1);
      var xs = CFG.pegXs;
      for (var i = 0; i < CFG.disks; i++) {
        this.burst(xs[2], CFG.baseY - 20 - i * CFG.slotH, [DISK_COLORS[i], 0xffffff], 10);
      }
      this.time.delayedCall(550, function () {
        self.showModal(true, 'TOWER MOVED!', [
          { label: 'MOVES', value: String(self.moves) + '   (par 31)', big: true },
          { label: 'STARS', value: stars + ' of 3' },
          { label: 'BEST MOVES', value: String(self.best) }
        ]);
      });
    },

    showModal: function (win, headline, rows) {
      var self = this;
      this.state = 'over';
      var c = this.add.container(0, 0).setDepth(300);
      this.overC = c;
      var overlay = this.add.rectangle(W / 2, H / 2, W, H, 0x05071c, 0.62).setAlpha(0);
      c.add(overlay);
      this.tweens.add({ targets: overlay, alpha: { from: 0, to: 1 }, duration: 260 });
      var pw = 332, ph = 440, py = 380;
      var pc = this.add.container(W / 2, py).setAlpha(0).setScale(0.82);
      c.add(pc);
      var panelG = this.add.graphics();
      panelG.fillStyle(0x2e2038, 0.97);
      panelG.fillRoundedRect(-pw / 2, -ph / 2, pw, ph, 26);
      panelG.lineStyle(2, 0x5a4472, 0.9);
      panelG.strokeRoundedRect(-pw / 2 + 1, -ph / 2 + 1, pw - 2, ph - 2, 26);
      panelG.fillStyle(0xffffff, 0.05);
      panelG.fillRoundedRect(-pw / 2 + 12, -ph / 2 + 12, pw - 24, 64, 16);
      pc.add(panelG);
      var hl = this.add.text(0, -172, headline, { fontFamily: FONT, fontSize: '34px', fontStyle: 'bold', color: win ? '#ffd166' : '#ffffff' }).setOrigin(0.5);
      hl.setShadow(0, 3, 'rgba(0,0,0,0.4)', 6, true, true);
      pc.add(hl);
      for (var i = 0; i < rows.length; i++) {
        var row = rows[i], yL = -118 + i * 76;
        var lab = this.add.text(0, yL, row.label, { fontFamily: FONT, fontSize: '15px', fontStyle: 'bold', color: '#9a7fc9' }).setOrigin(0.5).setAlpha(0.9);
        var val = this.add.text(0, yL + 34, row.value, { fontFamily: FONT, fontSize: row.big ? '34px' : '24px', fontStyle: 'bold', color: row.big ? (win ? '#ffe08a' : '#ffffff') : '#e0c9ff' }).setOrigin(0.5);
        pc.add([lab, val]);
      }
      var retry = this.makeButton(0, 124, 252, 58, win ? 'PLAY AGAIN' : 'RETRY', 1, function () {
        self.overC.destroy(true); self.overC = null; self.startGame();
      });
      var menu = this.makeButton(0, 196, 252, 44, 'MENU', 0, function () {
        self.overC.destroy(true); self.overC = null; self.showMenu();
      });
      pc.add([retry, menu]);
      var sfFix = function (obj) { if (obj.setScrollFactor) obj.setScrollFactor(0); if (obj.list) for (var i = 0; i < obj.list.length; i++) sfFix(obj.list[i]); };
      sfFix(c);
      this.tweens.add({ targets: pc, alpha: { from: 0, to: 1 }, scale: { from: 0.82, to: 1 }, duration: 320, ease: 'Back.Out' });
      if (win) this.confetti();
    },

    makeButton: function (x, y, w, h, label, kind, cb) {
      var c = this.add.container(x, y);
      var g = this.add.graphics();
      var main = kind === 1;
      var base = main ? 0xb88fff : 0x3a2a4e;
      var dark = main ? 0x8a5ad9 : 0x2a1c3a;
      var draw = function (down) {
        g.clear();
        g.fillStyle(0x000000, 0.28);
        g.fillRoundedRect(-w / 2, -h / 2 + 4, w, h, h / 2);
        g.fillStyle(down ? dark : base, 1);
        g.fillRoundedRect(-w / 2, -h / 2, w, h, h / 2);
        g.fillStyle(0xffffff, down ? 0.1 : 0.18);
        g.fillRoundedRect(-w / 2 + 4, -h / 2 + 3, w - 8, h * 0.42, h * 0.2);
        g.lineStyle(2, main ? 0xe0d0ff : 0x5a4472, 0.9);
        g.strokeRoundedRect(-w / 2 + 1, -h / 2 + 1, w - 2, h - 2, h / 2);
      };
      draw(false);
      var t = this.add.text(0, 1, label, { fontFamily: FONT, fontSize: (h >= 52 ? '22px' : '19px'), fontStyle: 'bold', color: main ? '#2b0a5c' : '#e0c9ff' }).setOrigin(0.5);
      t.setShadow(0, 2, 'rgba(0,0,0,0.25)', 4, true, true);
      c.add([g, t]);
      c.setInteractive(new Phaser.Geom.Rectangle(-w / 2, -h / 2, w, h), Phaser.Geom.Rectangle.Contains);
      c.on('pointerdown', function () { draw(true); c.setScale(0.95); this.sfx.unlock(); this.sfx.click(); }, this);
      c.on('pointerout', function () { draw(false); c.setScale(1); });
      c.on('pointerup', function () { draw(false); c.setScale(1); cb(); });
      return c;
    },

    confetti: function () {
      var em = this.add.particles(0, 0, 'p_sq', {
        speed: { min: 130, max: 360 }, angle: { min: 205, max: 335 }, gravityY: 520,
        lifespan: { min: 900, max: 1700 }, scale: { start: 1, end: 0.15 }, rotate: { start: 0, end: 360 },
        tint: [0xffd166, 0xef476f, 0x06d6a0, 0x4cc9f0, 0xff9770, 0xffffff], emitting: false
      }).setDepth(330);
      em.explode(24, W * 0.3, 240);
      em.explode(24, W * 0.7, 240);
      this.time.delayedCall(2000, function () { em.destroy(); });
    }
  });

  if (window.Phaser) {
    var game = new Phaser.Game({
      type: Phaser.AUTO, parent: 'game', width: W, height: H,
      backgroundColor: '#2e2038', banner: false, audio: { noAudio: true },
      scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
      render: { antialias: true },
      scene: [HanoiTower]
    });
    window.G = { get scene() { return game.scene.getScene('game'); } };
  } else {
    document.getElementById('game').innerHTML = '<div class="err">Needs internet: Phaser CDN could not be loaded.<br>Please reconnect and refresh the page.</div>';
  }

})();
</script>
</body>
</html>

`;
