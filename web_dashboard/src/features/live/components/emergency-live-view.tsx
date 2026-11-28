import type { LiveEmergencyState } from "../model/live-emergency-reducer";
import { selectMapCenter } from "../model/live-emergency-reducer";
import { LiveAudioQueuePlayer } from "./live-audio-queue-player";
import { LiveMap } from "./live-map";

interface EmergencyLiveViewProps {
  state: LiveEmergencyState;
  mapClassName: string;
}

/** Map + ambient audio queue for one emergency; shared by the Central panel and /live/[token]. */
export function EmergencyLiveView({ state, mapClassName }: EmergencyLiveViewProps) {
  const alert = Boolean(state.emergency && state.emergency.status !== "RESOLVED");

  return (
    <>
      <div className={mapClassName}>
        <LiveMap
          center={selectMapCenter(state)}
          track={state.track}
          hasFix={state.track.length > 0 || Boolean(state.emergency?.location)}
          alert={alert}
        />
      </div>
      {state.hydrated ? (
        <LiveAudioQueuePlayer key={state.emergencyId} chunks={state.chunks} />
      ) : (
        <p className="rounded-xl border border-line bg-surface p-4 text-sm text-muted">
          Cargando audio ambiental…
        </p>
      )}
    </>
  );
}
