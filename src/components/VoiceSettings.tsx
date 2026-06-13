import { useState, useEffect } from "react";

export function VoiceSettings() {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedId, setSelectedId] = useState<string>(() => {
    return localStorage.getItem("preferred_microphone") || "default";
  });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function loadDevices() {
      try {
        // Request permissions first so enumerateDevices returns labels
        await navigator.mediaDevices.getUserMedia({ audio: true }).then(stream => {
          stream.getTracks().forEach(t => t.stop());
        }).catch(() => {
          setError("Microphone permission required to list devices.");
        });

        const allDevices = await navigator.mediaDevices.enumerateDevices();
        const audioInputs = allDevices.filter(d => d.kind === "audioinput");
        setDevices(audioInputs);
      } catch (err: any) {
        console.error("Failed to list audio devices", err);
      }
    }

    loadDevices();

    navigator.mediaDevices.addEventListener("devicechange", loadDevices);
    return () => navigator.mediaDevices.removeEventListener("devicechange", loadDevices);
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const newId = e.target.value;
    setSelectedId(newId);
    localStorage.setItem("preferred_microphone", newId);
  };

  return (
    <div className="space-y-3">
      {error && <div className="text-[10px] text-red-500 font-mono">{error}</div>}
      <div className="flex flex-col gap-1.5">
        <label className="font-mono text-[10px] tracking-wider text-charcoal/60 dark:text-cream/60 uppercase">
          Microphone Input
        </label>
        <select
          value={selectedId}
          onChange={handleChange}
          className="
            w-full font-mono text-[10px] bg-transparent
            border border-charcoal/20 dark:border-cream/20
            text-charcoal dark:text-cream
            px-3 py-2 outline-none
            focus:border-accent transition-colors
          "
        >
          <option value="default" className="bg-cream dark:bg-charcoal-mid">System Default</option>
          {devices.map(device => (
            <option key={device.deviceId} value={device.deviceId} className="bg-cream dark:bg-charcoal-mid">
              {device.label || `Microphone (${device.deviceId.slice(0, 5)}...)`}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
