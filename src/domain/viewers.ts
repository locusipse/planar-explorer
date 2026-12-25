/** The Forma viewers this explorer started: one per folder, ended with it. */
import { isAbsolute } from "node:path";
import { NoViewer, startViewer, type Viewer } from "../libs/forma.js";

/** How long forma may take to serve, and to end when asked. */
export interface Waits {
  address: number;
  end: number;
}

export interface Viewers {
  /**
   * The address of the folder's viewer, starting one when none runs.
   * @throws NoViewer when forma is missing or fails, or the explorer is ending.
   */
  open(folder: string): Promise<string>;
  /** Asks every viewer to end, and ends those that have not in time. */
  close(): Promise<void>;
  /** Ends every viewer at once; safe to call while the process exits. */
  kill(): void;
}

export function viewers(program: string, waits: Waits = { address: 30_000, end: 6_000 }): Viewers {
  const byFolder = new Map<string, Viewer>();
  // Every process not yet ended, those already dropped from byFolder included.
  const running = new Set<Viewer>();
  let closed = false;

  return {
    open(folder) {
      if (closed) return Promise.reject(new NoViewer("The explorer is ending."));
      if (!isAbsolute(folder)) {
        return Promise.reject(new NoViewer("The project's folder is not an absolute path."));
      }
      const held = byFolder.get(folder);
      if (held) return held.address;
      const viewer = startViewer(program, folder, waits.address);
      byFolder.set(folder, viewer);
      running.add(viewer);
      const drop = () => {
        if (byFolder.get(folder) === viewer) byFolder.delete(folder);
      };
      viewer.address.catch(drop);
      void viewer.exited.then(() => {
        drop();
        running.delete(viewer);
      });
      return viewer.address;
    },
    async close() {
      closed = true;
      const all = [...running];
      for (const viewer of all) viewer.end(false);
      const late = setTimeout(() => {
        for (const viewer of running) viewer.end(true);
      }, waits.end);
      await Promise.all(all.map((viewer) => viewer.exited));
      clearTimeout(late);
    },
    kill() {
      closed = true;
      for (const viewer of running) viewer.end(true);
    },
  };
}
