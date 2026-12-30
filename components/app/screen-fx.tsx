"use client";
import * as React from "react";

/**
 * Moving between screens. React takes the old screen away the instant the new one is ready, so a
 * picture of it is kept until the new one has something to show, then one blends into the other (.route-in).
 * The picture is a copy that can't be touched. After HOLD the new screen comes in even if it is still loading.
 */
const HOLD = 400;
type Props = { path: string; slide: string; children: React.ReactNode };

export class ScreenFx extends React.Component<Props> {
  /** The picture still being held, when you move on before the new screen was ready. */
  private held: HTMLElement | null = null;
  private stop: () => void = () => {};

  getSnapshotBeforeUpdate(prev: Props): HTMLElement | null {
    if (prev.path === this.props.path || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return null;
    if (this.held) return this.held;
    const old = document.querySelector<HTMLElement>("main[data-screen]");
    if (!old || !old.animate) return null;
    const at = old.getBoundingClientRect();
    const copy = document.createElement("div");
    copy.className = old.className;
    for (const n of Array.from(old.childNodes)) copy.append(n.cloneNode(true));
    copy.querySelectorAll("[id]").forEach((n) => n.removeAttribute("id"));
    Object.assign(copy.style, { position: "absolute", top: `${at.top}px`, left: `${at.left}px`, width: `${at.width}px`, height: `${at.height}px`, margin: "0" });
    const layer = document.createElement("div");
    layer.className = "screen-out";
    layer.setAttribute("aria-hidden", "true");
    layer.inert = true;
    layer.append(copy);
    return layer;
  }
  componentDidUpdate(_p: Props, _s: unknown, layer: HTMLElement | null) {
    if (!layer) return;
    this.stop();
    if (this.held !== layer) {
      document.querySelectorAll(".screen-out").forEach((n) => n.remove());
      document.body.append(layer);
    }
    this.held = layer;
    const main = document.querySelector<HTMLElement>("main[data-screen]");
    if (main) main.style.animationPlayState = "paused"; // still invisible: its fade hasn't begun
    const x = this.props.slide === "next" ? -14 : this.props.slide === "prev" ? 14 : 0;
    let frame = 0;
    const go = () => {
      this.stop();
      this.held = null;
      if (main) main.style.animationPlayState = "";
      layer.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: `translate3d(${x}px, 0, 0)` }], { duration: 200, easing: "ease-out", fill: "forwards" });
      setTimeout(() => layer.remove(), 230);
    };
    const look = () => (main?.querySelector(":scope > [aria-label=Loading]") ? (frame = requestAnimationFrame(look)) : go());
    const late = setTimeout(go, HOLD); // also when the tab is in the background, where frames don't run
    this.stop = () => (cancelAnimationFrame(frame), clearTimeout(late));
    frame = requestAnimationFrame(look);
  }
  componentWillUnmount() {
    this.stop();
    this.held?.remove();
  }
  render() {
    return this.props.children;
  }
}
