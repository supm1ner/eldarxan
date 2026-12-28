import * as T from "three";
import type { Look } from "./look";
import "./interaction.css";

export type InteractionActions = {
  getMode(): string;
  exitCar(): boolean;
  togglePhoto(): void;
  snapshot(): HTMLCanvasElement;
  dirty(): void;
};
type Signal = "off" | "left" | "right" | "hazard";

export function interactions(look: Look, a: InteractionActions) {
  const header = document.querySelector("header")!;
  const root = document.createElement("div");
  root.id = "road-tools";
  root.innerHTML = `<button type="button" class="rt-trigger" aria-label="Управление и настройки камеры" title="Управление и камера" aria-expanded="false" aria-controls="road-panel"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h8m4 0h6M3 12h3m4 0h11M3 18h12m4 0h2"/><circle cx="13" cy="6" r="2"/><circle cx="8" cy="12" r="2"/><circle cx="17" cy="18" r="2"/></svg></button>
  <div id="road-panel" hidden>
    <b class="rt-title">Управление</b>
    <div class="rt-drive">
      <button type="button" data-rt="left" aria-pressed="false">← Левый <kbd>Z</kbd></button>
      <button type="button" data-rt="right" aria-pressed="false">Правый → <kbd>X</kbd></button>
      <button type="button" data-rt="hazard" aria-pressed="false">Аварийка <kbd>B</kbd></button>
      <button type="button" data-rt="headlights" aria-pressed="true">Фары <kbd>F</kbd></button>
      <button type="button" data-rt="exit">Выйти из авто <kbd>E</kbd></button>
    </div>
    <button type="button" data-rt="photo">Фоторежим <kbd>P</kbd></button>
    <fieldset><legend>Инверсия обзора</legend>
      <label><input type="checkbox" data-axis="x"/> По горизонтали</label>
      <label><input type="checkbox" data-axis="y"/> По вертикали</label>
      <label><input type="checkbox" data-option="center"/> Возврат камеры вперёд</label>
      <label><input type="checkbox" data-option="free"/> Обзор без зажатой мыши</label>
      <small class="rt-camera-help">Мышь: удерживай левую или правую кнопку · C: вид · V: сброс · Q: взгляд назад</small>
    </fieldset>
  </div>`;
  header.append(root);
  const rearButton=document.createElement("button");
  rearButton.id="rear-look";
  rearButton.type="button";
  rearButton.title="Удерживай для взгляда назад (Q)";
  rearButton.setAttribute("aria-label","Взгляд назад (удерживать)");
  rearButton.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 9c0 5-4 8-10 8H4m0 0 5-5m-5 5 5 5M17 3l3 6-6 1"/></svg>';
  rearButton.dataset.key="KeyQ";
  header.insertBefore(rearButton,root);
  const toast = document.createElement("div");
  toast.id = "road-toast";
  toast.setAttribute("role", "status");
  toast.hidden = true;
  document.body.append(toast);
  let toastTimeout = 0;
  function say(text: string) {
    clearTimeout(toastTimeout);
    toast.textContent = text;
    toast.hidden = false;
    toastTimeout = window.setTimeout(() => { toast.hidden = true; }, 2600);
  }
  const photo = document.createElement("div");
  photo.id = "road-photo";
  photo.hidden = true;
  photo.innerHTML = `<div class="rt-photo-cap"><strong>Фоторежим</strong><span>Перетащи для обзора · WASD сдвигает центр кадра</span></div>
    <div class="rt-photo-toolbar">
    <button type="button" data-shot="minus" aria-label="Отдалить" title="Отдалить">−</button>
    <button type="button" data-shot="plus" aria-label="Приблизить" title="Приблизить">+</button>
    <button type="button" data-shot="lower" aria-label="Опустить камеру" title="Опустить камеру">↓</button>
    <button type="button" data-shot="raise" aria-label="Поднять камеру" title="Поднять камеру">↑</button>
    <button type="button" data-shot="lens" title="Выбрать угол обзора">50°</button>
    <button type="button" data-shot="save">Снять PNG</button><button type="button" data-shot="close">Назад</button></div>`;
  document.body.append(photo);
  const panel = root.querySelector<HTMLElement>("#road-panel")!;
  const trigger = root.querySelector<HTMLButtonElement>(".rt-trigger")!;
  const driveBtns = root.querySelector<HTMLElement>(".rt-drive")!;
  const photoBtn = root.querySelector<HTMLButtonElement>('[data-rt="photo"]')!;
  const button = Object.fromEntries(Array.from(root.querySelectorAll<HTMLButtonElement>("[data-rt]"), b => [b.dataset.rt!, b]));
  let headlights = true, signal: Signal = "off", previousSignal: Signal = "off", blinkStart = 0;
  const photoFocus = new T.Vector3(), initialFocus = new T.Vector3();
  let baseYaw = 0, baseTilt = 0.27, range = 8, height = 0, lens = 50;
  let prior = { yaw: 0, pitch: 0, zoom: 1 };
  function panelOpen(open: boolean) {
    panel.hidden = !open;
    trigger.setAttribute("aria-expanded", String(open));
  }
  trigger.onclick = () => panelOpen(panel.hidden);
  document.addEventListener("pointerdown", e => {
    if (!panel.hidden && !e.composedPath().includes(root)) panelOpen(false);
  });
  root.querySelectorAll<HTMLInputElement>("[data-axis]").forEach(input => {
    const x = input.dataset.axis === "x";
    input.checked = x ? look.invertX : look.invertY;
    input.onchange = () => {look.setInverted(x ? "x" : "y", input.checked); a.dirty();};
  });
  root.querySelectorAll<HTMLInputElement>("[data-option]").forEach(input=>{
    const center=input.dataset.option==="center";
    input.checked=center?look.autoCenter:look.freeLook;
    input.onchange=()=>{look.setOption(center?"center":"free",input.checked);a.dirty();};
  });
  function syncSignals() {
    for (const s of ["left","right","hazard"]) button[s].setAttribute("aria-pressed", String(signal === s));
    button.headlights.setAttribute("aria-pressed", String(headlights));
  }
  function doAction(choice: string) {
    const mode = a.getMode();
    if (choice === "photo") {
      if (mode === "drive" || mode === "foot" || mode === "photo") {
        panelOpen(false);
        a.togglePhoto();
      }
      return;
    }
    if (mode !== "drive") return;
    if (choice === "left" || choice === "right") {
      signal = signal === choice ? "off" : choice;
      previousSignal = "off";
      blinkStart = performance.now();
      say(signal === "off" ? "Поворотник выключен" : choice === "left" ? "Левый поворотник" : "Правый поворотник");
    } else if (choice === "hazard") {
      if (signal === "hazard") { signal = previousSignal; previousSignal = "off"; }
      else { previousSignal = signal; signal = "hazard"; }
      blinkStart = performance.now();
      say(signal === "hazard" ? "Аварийка включена" : "Аварийка выключена");
    } else if (choice === "headlights") {
      headlights = !headlights;
      say(headlights ? "Фары включены" : "Фары выключены");
    } else if (choice === "exit") {
      panelOpen(false);
      if (!a.exitCar()) say("Полностью останови машину в безопасном месте, чтобы выйти");
    }
    syncSignals();
    a.dirty();
  }
  for (const [name, node] of Object.entries(button)) node.onclick = () => doAction(name);
  const lensButton = photo.querySelector<HTMLButtonElement>('[data-shot="lens"]')!;
  function changeShot(kind: string) {
    if (kind === "close") { a.togglePhoto(); return; }
    if (kind === "save") {
      // WebGL may discard the drawing buffer between frames. snapshot() rerenders
      // synchronously; the copy is started before control returns to the browser.
      try {
        a.snapshot().toBlob(blob => {
          if (!blob) { say("Не удалось сохранить кадр"); return; }
          const url = URL.createObjectURL(blob);
          const link = document.createElement("a");
          link.href = url;
          link.download = "ELDARHANKA-" + new Date().toISOString().replace(/[:.]/g, "-") + ".png";
          document.body.append(link);
          link.click();
          link.remove();
          window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
        }, "image/png");
      } catch { say("Браузер не разрешил сохранить кадр"); }
      return;
    }
    if (kind === "lens") {
      lens = lens === 50 ? 32 : lens === 32 ? 72 : 50;
      lensButton.textContent = lens + "°";
    } else if (kind === "raise" || kind === "lower") {
      height = T.MathUtils.clamp(height + (kind === "raise" ? 0.4 : -0.4), -0.55, 4);
    } else {
      range = T.MathUtils.clamp(range * (kind === "plus" ? 0.79 : 1.26), 1.5, 27);
    }
    a.dirty();
  }
  for (const b of photo.querySelectorAll<HTMLButtonElement>("[data-shot]")) b.onclick = () => changeShot(b.dataset.shot!);
  function modeChanged() {
    const mode = a.getMode();
    panelOpen(false);
    driveBtns.hidden = mode !== "drive";
    rearButton.hidden = mode !== "drive";
    photoBtn.hidden = mode !== "drive" && mode !== "foot";
    root.hidden = mode === "photo";
    photo.hidden = mode !== "photo";
    if (mode === "menu") { signal = previousSignal = "off"; syncSignals(); }
  }
  modeChanged();
  return {
    modeChanged,
    lights(now: number) {
      const on = (Math.max(0, now - blinkStart) % 760) < 370;
      return { headlights, left: on && (signal === "left" || signal === "hazard"), right: on && (signal === "right" || signal === "hazard") };
    },
    handleKey(code: string) {
      const mode = a.getMode();
      if (mode === "photo") {
        if (code === "KeyP" || code === "Escape") {a.togglePhoto(); return true;}
        if (code === "Enter" || code === "NumpadEnter") {changeShot("save"); return true;}
        return false;
      }
      if (code === "Escape" && !panel.hidden) { panelOpen(false); return true; }
      if (code === "KeyP" && (mode === "drive" || mode === "foot")) {doAction("photo"); return true;}
      const command: Record<string,string> = {KeyZ:"left",KeyX:"right",KeyB:"hazard",KeyF:"headlights",KeyE:"exit"};
      if (mode !== "drive" || !(code in command)) return false;
      doAction(command[code]); return true;
    },
    beginPhoto(camera: T.PerspectiveCamera, target: T.Vector3) {
      prior = {yaw:look.yaw,pitch:look.pitch,zoom:look.zoom};
      photoFocus.copy(target); photoFocus.y += 0.85; initialFocus.copy(photoFocus);
      const dx = camera.position.x - photoFocus.x, dz = camera.position.z - photoFocus.z;
      const horizontal = Math.hypot(dx, dz);
      baseYaw = Math.atan2(-dx, dz);
      range = T.MathUtils.clamp(Math.hypot(horizontal, camera.position.y - photoFocus.y), 3, 18);
      baseTilt = T.MathUtils.clamp(Math.atan2(camera.position.y - photoFocus.y, horizontal), 0.12, 0.9);
      height = 0; lens = 50; lensButton.textContent = "50°";
      look.reset();
    },
    endPhoto() {look.reset(); Object.assign(look, prior);},
    framePhoto(camera: T.PerspectiveCamera, dt: number, keys: Set<string>) {
      const yaw = baseYaw + look.yaw, tilt = T.MathUtils.clamp(baseTilt + look.pitch, 0.05, 1.44), dist = range * look.zoom;
      const right = +keys.has("KeyD") - +keys.has("KeyA"), fwd = +keys.has("KeyW") - +keys.has("KeyS");
      const step = Math.min(dt, 0.1) * 4 / Math.max(1, Math.hypot(right, fwd));
      photoFocus.x = T.MathUtils.clamp(photoFocus.x + (Math.cos(yaw)*right + Math.sin(yaw)*fwd)*step, initialFocus.x-12, initialFocus.x+12);
      photoFocus.z = T.MathUtils.clamp(photoFocus.z + (Math.sin(yaw)*right - Math.cos(yaw)*fwd)*step, initialFocus.z-12, initialFocus.z+12);
      const y = photoFocus.y + height;
      camera.clearViewOffset();
      camera.position.set(photoFocus.x - Math.sin(yaw)*dist*Math.cos(tilt), Math.max(0.22, y+Math.sin(tilt)*dist), photoFocus.z + Math.cos(yaw)*dist*Math.cos(tilt));
      camera.lookAt(photoFocus.x, y, photoFocus.z);
      camera.fov = lens; camera.updateProjectionMatrix();
    },
  };
}
