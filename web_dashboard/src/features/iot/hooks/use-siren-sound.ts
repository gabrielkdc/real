"use client";

import { useEffect, useRef } from "react";

const BASE_HZ = 900;
const SWEEP_HZ = 350;
const WAIL_HZ = 0.5;
const VOLUME = 0.05;

/**
 * Synthesizes a wailing community siren with the Web Audio API while `active` is true.
 * Kept quiet on purpose so it does not cover the live ambient audio during the pitch.
 */
export function useSirenSound(active: boolean): void {
  const contextRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    if (!active) return;
    const context = (contextRef.current ??= new AudioContext());
    void context.resume();

    const siren = context.createOscillator();
    siren.type = "sawtooth";
    siren.frequency.value = BASE_HZ;

    const wail = context.createOscillator();
    wail.frequency.value = WAIL_HZ;
    const sweep = context.createGain();
    sweep.gain.value = SWEEP_HZ;
    wail.connect(sweep);
    sweep.connect(siren.frequency);

    const volume = context.createGain();
    volume.gain.value = VOLUME;
    siren.connect(volume);
    volume.connect(context.destination);

    siren.start();
    wail.start();
    return () => {
      siren.stop();
      wail.stop();
      siren.disconnect();
      wail.disconnect();
      sweep.disconnect();
      volume.disconnect();
    };
  }, [active]);

  useEffect(
    () => () => {
      void contextRef.current?.close();
    },
    [],
  );
}
