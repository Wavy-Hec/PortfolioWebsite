document.body.insertAdjacentHTML(
  'beforeend',
  `<div class="game-overlay" role="dialog" aria-modal="true"
    aria-label="Big Shell: a hidden stealth mini-game" hidden>
    <div class="game-frame" data-part="frame" tabindex="-1">
      <div class="game-bar">
        <span class="game-name">► BIG SHELL</span>
        <span class="game-frequency" data-part="frequency">140.85</span>
        <button type="button" class="game-button" data-part="mute" title="Toggle sound">SND ON</button>
        <button type="button" class="game-button" data-part="exit" title="Disconnect (Esc)">× EXIT</button>
      </div>
      <div class="game-status">
        <span class="game-badge" data-part="badge">NORMAL</span>
        <span class="game-life" data-part="lifeMeter">LIFE <span class="game-lifebar"><i data-part="lifeFill"></i></span></span>
        <span>INTEL <b data-part="intel">[ ]</b></span>
        <span>OP <b data-part="op">1/3</b></span>
        <span>T <b data-part="time">0:00</b></span>
      </div>
      <div class="game-stage">
        <canvas class="game-canvas" data-part="canvas" aria-hidden="true"></canvas>
        <div class="game-flash" data-part="flash"></div>
        <div class="game-roll"></div>
        <div class="game-hazard"></div>
        <div class="game-hazard"></div>
        <div class="game-toast" data-part="toast" aria-hidden="true"></div>
        <div class="game-screen" data-part="screen">
          <i class="game-beam"></i>
          <span class="game-caller" data-part="caller"></span>
          <h2 data-part="title"></h2>
          <div class="game-call" aria-hidden="true">
            <div class="game-portrait"><div class="game-raiden"><i></i><b></b></div><span>RAIDEN</span></div>
            <div class="game-dial">
              <div class="game-wave"><i></i><i></i><i></i><i></i><i></i></div>
              <div class="game-strip">
                <i data-part="needle"></i>
                <b style="left: 0">140</b><b style="left: 50%">141</b><b style="left: 100%">142</b>
              </div>
              <span class="game-number" data-part="number">140.85</span>
            </div>
            <div class="game-portrait"><div><canvas data-part="colonel"></canvas></div><span>COLONEL</span></div>
          </div>
          <p class="game-verdict" data-part="verdict"></p>
          <div class="game-stats" data-part="stats"></div>
          <p class="game-record" data-part="record"></p>
          <p class="game-message" data-part="message"></p>
          <p class="game-hint" data-part="hint"></p>
          <p class="game-prompt" data-part="prompt"></p>
          <button type="button" class="game-button" data-part="retry">RETRY OP</button>
        </div>
        <div class="game-pad" aria-hidden="true">
          <button data-hold="up" tabindex="-1">▲</button>
          <button data-hold="left" tabindex="-1">◀</button>
          <button data-hold="right" tabindex="-1">▶</button>
          <button data-hold="down" tabindex="-1">▼</button>
          <button data-press="pause" tabindex="-1" title="Pause">❚❚</button>
        </div>
        <div class="game-actions" aria-hidden="true">
          <button data-hold="run" tabindex="-1">RUN</button>
          <button data-press="box" tabindex="-1">BOX</button>
          <button data-press="knock" tabindex="-1">KNOCK</button>
          <button data-press="choke" tabindex="-1">CHOKE</button>
        </div>
      </div>
      <div class="game-keys">
        <span><kbd>WASD</kbd> / <kbd>↑↓←→</kbd> move</span>
        <span><kbd>Shift</kbd> run</span>
        <span><kbd>B</kbd> box</span>
        <span><kbd>K</kbd> knock</span>
        <span><kbd>F</kbd> choke</span>
        <span><kbd>R</kbd> retry</span>
        <span><kbd>Esc</kbd> pause/exit</span>
      </div>
      <div class="sr-only" data-part="live" aria-live="assertive"></div>
    </div>
  </div>`,
);

export const overlay = document.body.lastElementChild;
export const parts = Object.fromEntries(
  Array.from(overlay.querySelectorAll('[data-part]'), part => [part.dataset.part, part]),
);
export const coarsePointer = matchMedia('(pointer: coarse)');

const { live, toast } = parts;
let toastTimer = 0;

export function hideToast() {
  clearTimeout(toastTimer);
  toast.classList.remove('show');
}

export function showToast(message, ms = 2200) {
  live.textContent = message;
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, ms);
}

export function restartAnimation(element, className) {
  element.classList.remove(className);
  void element.offsetWidth; // lays the page out without the class
  element.classList.add(className);
}
