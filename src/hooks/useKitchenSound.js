import {
  useEffect,
  useRef,
  useState,
  useCallback,
} from "react";

export default function useKitchenSound(
  orders,
  loading,
  fromCache
) {
  const [enabled, setEnabled] =
    useState(false);

  const audioRef = useRef(null);

  const previousOrders =
    useRef(new Set());

  const initialized =
    useRef(false);

  const playSound = useCallback(() => {
    const context = audioRef.current;

    if (
      !context ||
      context.state !== "running"
    ) {
      return;
    }

    const now = context.currentTime;

    [660, 880, 1046].forEach(
      (frequency, index) => {
        const oscillator =
          context.createOscillator();

        const gain =
          context.createGain();

        oscillator.type = "sine";

        oscillator.frequency.value =
          frequency;

        oscillator.connect(gain);

        gain.connect(
          context.destination
        );

        const start =
          now + index * 0.18;

        gain.gain.setValueAtTime(
          0.001,
          start
        );

        gain.gain.exponentialRampToValueAtTime(
          0.15,
          start + 0.03
        );

        gain.gain.exponentialRampToValueAtTime(
          0.001,
          start + 0.25
        );

        oscillator.start(start);

        oscillator.stop(start + 0.28);
      }
    );
  }, []);

  async function toggleSound() {
    if (enabled) {
      setEnabled(false);
      return false;
    }

    const AudioContext =
      window.AudioContext ||
      window.webkitAudioContext;

    if (!AudioContext) {
      throw new Error(
        "Audio notifications are not supported."
      );
    }

    if (!audioRef.current) {
      audioRef.current =
        new AudioContext();
    }

    await audioRef.current.resume();

    setEnabled(true);

    playSound();

    return true;
  }

  useEffect(() => {
    if (loading || fromCache) return;

    const currentIds = new Set(
      orders.map((order) => order.id)
    );

    if (!initialized.current) {
      previousOrders.current =
        currentIds;

      initialized.current = true;

      return;
    }

    const newOrders = orders.filter(
      (order) =>
        order.status === "pending" &&
        !previousOrders.current.has(
          order.id
        )
    );

    if (newOrders.length > 0 && enabled) {
      playSound();
    }

    previousOrders.current = currentIds;

  }, [
    orders,
    loading,
    fromCache,
    enabled,
    playSound,
  ]);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.close()
          .catch(() => {});

        audioRef.current = null;
      }
    };
  }, []);

  return {
    enabled,
    toggleSound,
  };
}
