/*
 * garmin.js — activities pushed straight from Garmin.
 *
 * The route that works today needs none of this: turn on "Strava" under
 * Connected Apps in Garmin Connect and every watch upload arrives through the
 * Strava webhook, tagged with the watch it came from.
 *
 * This file is for the direct route. Garmin's Activity API is a partner
 * programme: you apply, they approve the app, and then Garmin POSTs activity
 * summaries to a URL you register. Point that at
 *
 *     /api/garmin/webhook?token=<GARMIN_WEBHOOK_TOKEN>
 *
 * and each summary goes through the same ingest as Strava, so a session that
 * arrives by both routes is recognised by its start time and stored once.
 *
 * Written against Garmin's published summary format; not yet exercised against
 * their live service, because that needs an approved partner key.
 */

import { ingestActivity } from './ingest.js';
import { familyOf } from '../../private/workouts/lib/types.js';

function labelFor(kind) {
  const k = String(kind || '').toUpperCase();
  if (/SWIM/.test(k)) return 'swim';
  if (/CYCLING|BIKING|RIDE/.test(k)) return 'bike';
  if (/RUNNING|RUN$/.test(k)) return 'run';
  if (/YOGA|PILATES|STRETCH|MOBILITY/.test(k)) return 'mobility';
  if (/STRENGTH|CARDIO|HIIT|FITNESS_EQUIPMENT|TRAINING/.test(k)) return 'gym';
  return 'other';
}

function positive(n, places) {
  if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0) return undefined;
  const f = Math.pow(10, places || 0);
  return Math.round(n * f) / f;
}

export function mapSummary(s) {
  const type = labelFor(s.activityType);
  const family = familyOf(type);
  const cardio = family !== 'strength' && family !== 'mobility';
  const startMs = Number(s.startTimeInSeconds) * 1000;
  const localMs = startMs + Number(s.startTimeOffsetInSeconds || 0) * 1000;

  const metrics = {
    calories: positive(s.activeKilocalories),
    avg_hr: positive(s.averageHeartRateInBeatsPerMinute),
    max_hr: positive(s.maxHeartRateInBeatsPerMinute),
    elapsed_s: positive(s.durationInSeconds)
  };
  if (cardio) {
    Object.assign(metrics, {
      distance_m: positive(s.distanceInMeters, 1),
      elev_m: positive(s.totalElevationGainInMeters, 1),
      avg_speed: positive(s.averageSpeedInMetersPerSecond, 3),
      max_speed: positive(s.maxSpeedInMetersPerSecond, 3)
    });
  }
  for (const k of Object.keys(metrics)) if (metrics[k] === undefined) delete metrics[k];

  const id = String(s.activityId || s.summaryId);
  return {
    provider: 'garmin',
    id: id,
    links: [],
    name: s.activityName || '',
    sport: s.activityType || '',
    type: type,
    family: family,
    date: new Date(localMs).toISOString().slice(0, 10),
    start: new Date(startMs).toISOString(),
    duration_s: positive(s.durationInSeconds) || null,
    metrics: metrics,
    splits: [],
    best_efforts: [],
    device: s.deviceName || 'Garmin',
    url: s.activityId ? 'https://connect.garmin.com/modern/activity/' + s.activityId : undefined
  };
}

export async function handlePush(store, body) {
  const list = body && Array.isArray(body.activities) ? body.activities : [];
  const out = [];
  for (const summary of list.slice(0, 50)) {
    if (!summary || !Number.isFinite(Number(summary.startTimeInSeconds))) continue;
    if (!(summary.activityId || summary.summaryId)) continue;
    out.push(await ingestActivity(store, mapSummary(summary)));
  }
  return out;
}
