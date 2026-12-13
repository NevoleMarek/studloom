import type { MosaicPlacement } from "../lib/mosaic-types";

import {
  fitsGuideStep,
  footprint,
  TARGET_MIN_PIECES,
  TARGET_MIN_STUDS,
  underfilled,
} from "./build-guide-workload";

type Cluster = Set<MosaicPlacement>;

const typeOf = (piece: MosaicPlacement) => `${piece.p}:${piece.c}`;

/** Removing a piece preserves connectivity if all its neighbors in the tray
 * can still reach one another. Interior pieces often need just a short detour. */
function* canRemove(
  piece: MosaicPlacement,
  donor: Cluster,
  neighbors: ReadonlyMap<string, MosaicPlacement[]>,
) {
  const adjacent = neighbors.get(piece.id)!.filter((p) => donor.has(p));
  if (adjacent.length <= 1) return true;
  const needed = new Set(adjacent.slice(1));
  const queue = [adjacent[0]],
    seen = new Set([piece, adjacent[0]]);
  for (let i = 0; i < queue.length; i++) {
    if (i && i % 512 === 0) yield;
    for (const next of neighbors.get(queue[i].id)!) {
      if (seen.has(next) || !donor.has(next)) continue;
      needed.delete(next);
      if (!needed.size) return true;
      seen.add(next);
      queue.push(next);
    }
  }
  return false;
}

/** Reassign work along an existing tray boundary. Grow small trays in turns
 * so neighboring pockets get a chance to claim nearby pieces. */
export function* balanceGuidePieces(
  groups: MosaicPlacement[][],
  neighbors: ReadonlyMap<string, MosaicPlacement[]>,
  installed: ReadonlySet<string>,
  trayLimit: number,
): Generator<void, MosaicPlacement[][]> {
  const owner = new Map<string, Cluster>();
  const active = new Set<Cluster>();
  const studs = new Map<Cluster, number>();
  for (const group of groups) {
    const cluster = new Set(group);
    for (const piece of group) owner.set(piece.id, cluster);
    active.add(cluster);
    studs.set(
      cluster,
      group.reduce((sum, p) => sum + footprint(p), 0),
    );
  }
  let work = 0;
  const pockets = [...active]
    .filter((cluster) => underfilled(cluster.size, studs.get(cluster)!))
    .sort((a, b) => a.size - b.size);
  if (!pockets.length) return groups;
  const typesByCluster = new Map(
    [...active].map((cluster) => {
      const counts = new Map<string, number>();
      for (const piece of cluster)
        counts.set(typeOf(piece), (counts.get(typeOf(piece)) ?? 0) + 1);
      return [cluster, counts] as const;
    }),
  );
  const fronts = pockets.map((cluster) => {
    const types = typesByCluster.get(cluster)!;
    const frontier = new Set([...cluster].flatMap((p) => neighbors.get(p.id)!));
    return { cluster, types, frontier, candidates: frontier.values() };
  });
  let changed = false;
  let moving = true;
  while (moving) {
    moving = false;
    for (const { cluster, types, frontier, candidates } of fronts) {
      if (!underfilled(cluster.size, studs.get(cluster)!)) continue;
      // Keep the iterator across rounds. A new boundary piece joins the back
      // of the queue. Each pocket considers a neighboring piece at most once.
      for (const piece of candidates) {
        if (++work % 256 === 0) yield;
        const donor = owner.get(piece.id);
        const count = footprint(piece);
        if (
          !donor ||
          cluster === donor ||
          donor.size <= TARGET_MIN_PIECES ||
          !fitsGuideStep(cluster.size + 1, studs.get(cluster)! + count)
        )
          continue;
        // Prioritize clearing a tiny pocket. Otherwise transfer only surplus
        // footprint, keeping both piece counts and the donor's stud floor intact.
        const fillsPocket = cluster.size < TARGET_MIN_PIECES;
        const suppliesStuds =
          studs.get(cluster)! < TARGET_MIN_STUDS &&
          studs.get(donor)! - count >= TARGET_MIN_STUDS;
        if (!fillsPocket && !suppliesStuds) continue;
        const type = typeOf(piece);
        if (
          !neighbors.get(piece.id)!.some((p) => cluster.has(p)) ||
          (!types.has(type) && types.size === trayLimit) ||
          !(yield* canRemove(piece, donor, neighbors))
        )
          continue;
        donor.delete(piece);
        cluster.add(piece);
        studs.set(cluster, studs.get(cluster)! + count);
        studs.set(donor, studs.get(donor)! - count);
        types.set(type, (types.get(type) ?? 0) + 1);
        const donorTypes = typesByCluster.get(donor)!;
        const left = donorTypes.get(type)! - 1;
        if (left) donorTypes.set(type, left);
        else donorTypes.delete(type);
        owner.set(piece.id, cluster);
        for (const next of neighbors.get(piece.id)!) frontier.add(next);
        changed = true;
        moving = true;
        break;
      }
    }
  }

  // Moving the last copy of a type out of a donor can make two adjacent
  // trays fit together. A union across a shared edge stays connected.
  for (const cluster of active) {
    const types = typesByCluster.get(cluster)!;
    const tried = new Set<Cluster>([cluster]);
    for (const piece of cluster) {
      for (const next of neighbors.get(piece.id)!) {
        if (++work % 512 === 0) yield;
        const other = owner.get(next.id);
        if (!other || tried.has(other)) continue;
        tried.add(other);
        const total = studs.get(cluster)! + studs.get(other)!;
        const otherTypes = typesByCluster.get(other)!;
        if (
          !fitsGuideStep(cluster.size + other.size, total) ||
          new Set([...types.keys(), ...otherTypes.keys()]).size > trayLimit
        )
          continue;
        for (const p of other) {
          cluster.add(p);
          owner.set(p.id, cluster);
        }
        for (const [type, n] of otherTypes)
          types.set(type, (types.get(type) ?? 0) + n);
        studs.set(cluster, total);
        active.delete(other);
        changed = true;
      }
    }
  }

  if (!changed) return groups;
  const pieces = groups.flat();
  // After trading boundary pieces, traverse the new trays from the
  // actual starting stud, entering each through an already installed edge.
  const entrances = new Set([pieces[0]]);
  for (const piece of pieces)
    if (neighbors.get(piece.id)!.some((n) => installed.has(n.id)))
      entrances.add(piece);
  const ordered: MosaicPlacement[][] = [];
  for (const seed of entrances) {
    const cluster = owner.get(seed.id)!;
    if (!active.delete(cluster)) continue;
    const queue = [seed];
    const seen = new Set([seed.id]);
    for (let head = 0; head < queue.length; head++) {
      for (const neighbor of neighbors.get(queue[head].id)!) {
        const other = owner.get(neighbor.id);
        if (other === cluster && !seen.has(neighbor.id)) {
          seen.add(neighbor.id);
          queue.push(neighbor);
        } else if (other && active.has(other)) entrances.add(neighbor);
      }
      if (++work % 512 === 0) yield;
    }
    ordered.push(queue);
  }
  return ordered;
}
