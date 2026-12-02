"use client";

import { useEffect, useRef } from "react";
import { profile } from "@/data/profile";
import { withBase } from "@/lib/site";
import { Badge } from "@/components/ui/Badge";

/** Parallax strength per layer, in px of travel across the viewport. */
const LAYERS = { glow: 10, name: -14, person: 22 } as const;

export function DepthHero() {
  const glow = useRef<HTMLDivElement>(null);
  const name = useRef<HTMLDivElement>(null);
  const person = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const fine = window.matchMedia("(pointer: fine)").matches;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!fine || calm) return;

    let frame = 0;
    let x = 0;
    let y = 0;
    const apply = () => {
      frame = 0;
      const layers: [HTMLElement | null, number][] = [
        [glow.current, LAYERS.glow],
        [name.current, LAYERS.name],
        [person.current, LAYERS.person],
      ];
      for (const [el, k] of layers) {
        if (el) el.style.transform = `translate3d(${x * k}px, ${y * k * 0.6}px, 0)`;
      }
    };
    const onMove = (e: PointerEvent) => {
      x = e.clientX / window.innerWidth - 0.5;
      y = e.clientY / window.innerHeight - 0.5;
      if (!frame) frame = requestAnimationFrame(apply);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  const [first, ...rest] = profile.name.split(" ");

  return (
    <section aria-labelledby="hero-name" className="depth-hero">
      <div className="depth-hero__inner">
        <div ref={glow} className="depth-hero__glow" aria-hidden="true" />
        <div ref={name} className="depth-hero__bigname" aria-hidden="true">
          {first}
          <br />
          {rest.join(" ")}
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element -- static export; avatar is a pre-sized webp pair */}
        <img
          ref={person}
          className="depth-hero__person"
          src={withBase("/avatar/avatar-962.webp")}
          srcSet={`${withBase("/avatar/avatar-640.webp")} 672w, ${withBase("/avatar/avatar-962.webp")} 1010w`}
          sizes="(min-width: 1024px) 700px, 90vw"
          width={1010}
          height={962}
          alt="Photo of Sainarayan Rajasekaran"
          fetchPriority="high"
          loading="eager"
          decoding="async"
        />
        <div className="depth-hero__copy">
          <h1 id="hero-name" className="text-2xl font-bold tracking-tight sm:text-4xl">
            {profile.name}
          </h1>
          <p className="mt-1 text-base font-semibold text-accent sm:mt-2 sm:text-xl">{profile.headline}</p>
          <p className="depth-hero__pitch mt-3 text-base leading-relaxed text-ink-muted">{profile.pitch}</p>
          <div className="mt-3 flex flex-wrap gap-2 sm:mt-4">
            <Badge dot>{profile.availability}</Badge>
            <Badge>{profile.location}</Badge>
          </div>
        </div>
      </div>
    </section>
  );
}
