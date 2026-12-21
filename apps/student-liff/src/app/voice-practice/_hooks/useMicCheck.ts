"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { evaluateMicCheck } from "../_lib/voicePractice";

export type MicCheckControls = {
  checkingMic: boolean;
  micCheck: string | null;
  volume: number;
  checkMicrophone: () => Promise<void>;
  startVolumeMeter: (stream: MediaStream) => void;
  stopVolumeMeter: () => void;
};

/**
 * Manages microphone permission checks, ambient/speech RMS sampling, and the
 * live Web Audio level meter with strict stream + AudioContext cleanup.
 */
export function useMicCheck(
  isConnected: boolean | (() => boolean) = false,
): MicCheckControls {
  const [checkingMic, setCheckingMic] = useState(false);
  const [micCheck, setMicCheck] = useState<string | null>(null);
  const [volume, setVolume] = useState(0);

  const analyserFrameRef = useRef<number | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const activeTestStreamRef = useRef<MediaStream | null>(null);
  const activeTestContextRef = useRef<AudioContext | null>(null);
  const mountedRef = useRef(true);
  const connectedCheckRef = useRef<() => boolean>(() => false);
  connectedCheckRef.current = () =>
    typeof isConnected === "function" ? isConnected() : isConnected;

  const stopVolumeMeter = useCallback(() => {
    if (analyserFrameRef.current !== null) {
      cancelAnimationFrame(analyserFrameRef.current);
      analyserFrameRef.current = null;
    }
    void audioContextRef.current?.close().catch(() => undefined);
    audioContextRef.current = null;
    if (mountedRef.current) setVolume(0);
  }, []);

  const startVolumeMeter = useCallback(
    (stream: MediaStream) => {
      stopVolumeMeter();
      const context = new AudioContext();
      audioContextRef.current = context;
      const analyser = context.createAnalyser();
      analyser.fftSize = 256;
      context.createMediaStreamSource(stream).connect(analyser);
      const values = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        if (!mountedRef.current || audioContextRef.current !== context) return;
        analyser.getByteFrequencyData(values);
        setVolume(
          values.reduce((sum, value) => sum + value, 0) / values.length / 255,
        );
        analyserFrameRef.current = requestAnimationFrame(tick);
      };
      tick();
    },
    [stopVolumeMeter],
  );

  const checkMicrophone = useCallback(async () => {
    if (checkingMic || connectedCheckRef.current()) return;
    setCheckingMic(true);
    setMicCheck("กำลังฟังเสียงรอบตัว… กรุณาเงียบสักครู่");
    let testStream: MediaStream | null = null;
    let context: AudioContext | null = null;
    try {
      testStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
        video: false,
      });
      activeTestStreamRef.current = testStream;
      if (!mountedRef.current) return;

      context = new AudioContext();
      activeTestContextRef.current = context;
      const analyser = context.createAnalyser();
      analyser.fftSize = 2048;
      context.createMediaStreamSource(testStream).connect(analyser);
      const samples = new Float32Array(analyser.fftSize);

      const listen = async (durationMs: number) => {
        const levels: number[] = [];
        const deadline = Date.now() + durationMs;
        while (Date.now() < deadline && mountedRef.current) {
          analyser.getFloatTimeDomainData(samples);
          levels.push(
            Math.sqrt(
              samples.reduce((sum, value) => sum + value * value, 0) /
                samples.length,
            ),
          );
          await new Promise((resolve) => window.setTimeout(resolve, 100));
        }
        return levels;
      };

      const quiet = await listen(1000);
      if (!mountedRef.current) return;
      setMicCheck("ลองพูดว่า “Hello Reedy” ด้วยเสียงปกติ");
      const speaking = await listen(2200);
      if (!mountedRef.current) return;
      setMicCheck(evaluateMicCheck(quiet, speaking));
    } catch (cause) {
      if (!mountedRef.current) return;
      const name = cause instanceof DOMException ? cause.name : "";
      setMicCheck(
        name === "NotAllowedError"
          ? "ยังไม่ได้อนุญาตไมค์ กรุณาเปิดสิทธิ์ไมโครโฟนใน LINE หรือเบราว์เซอร์ แล้วกดตรวจใหม่"
          : "ตรวจไมค์ไม่สำเร็จ ตรวจว่าอุปกรณ์เชื่อมต่ออยู่ แล้วกดตรวจใหม่",
      );
    } finally {
      testStream?.getTracks().forEach((track) => track.stop());
      if (activeTestStreamRef.current === testStream) {
        activeTestStreamRef.current = null;
      }
      if (context) void context.close().catch(() => undefined);
      if (activeTestContextRef.current === context) {
        activeTestContextRef.current = null;
      }
      if (mountedRef.current) setCheckingMic(false);
    }
  }, [checkingMic]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopVolumeMeter();
      activeTestStreamRef.current?.getTracks().forEach((track) => track.stop());
      activeTestStreamRef.current = null;
      void activeTestContextRef.current?.close().catch(() => undefined);
      activeTestContextRef.current = null;
    };
  }, [stopVolumeMeter]);

  return {
    checkingMic,
    micCheck,
    volume,
    checkMicrophone,
    startVolumeMeter,
    stopVolumeMeter,
  };
}
