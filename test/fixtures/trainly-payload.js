/**
 * Wire-shaped Trainly overlay payload, as returned by
 * GET https://www.trainlybynbhd.com/api/v1/public/overlay/event/<uuid>
 * (shape from Trainly's OpenAPI spec, v0.1.0-preview — RaidPal's event shape
 * plus `source` and a per-row `trainly_slot`).
 *
 * The lineup exercises what is Trainly-specific: Comet Kai's one hour-long
 * Trainly slot split into two 30-minute rows (orders 1–2, trainly_slot 1), a
 * break leaving a gap in `order` (no order 3), a Private profile, and one
 * hour-long OPEN slot also split into two rows (orders 5–6, trainly_slot 4).
 * Returns a fresh object per call.
 */
export const TRAINLY_ID = '98195170-714e-4a04-93f7-289cd937551f';

function row(order, starttime, trainlySlot, broadcaster = null) {
  return {
    order,
    starttime,
    slot_occupied: broadcaster != null,
    broadcaster_display_name: broadcaster?.name ?? null,
    broadcaster_image: broadcaster?.image ?? null,
    broadcaster_live: false,
    broadcaster_id: broadcaster?.id ?? null,
    user_timezone: null,
    trainly_slot: trainlySlot,
  };
}

export function makeTrainlyPayload(eventOverrides = {}) {
  return {
    source: 'trainly',
    event: {
      id: TRAINLY_ID,
      title: 'Overlay test train',
      description: '',
      status: 'published',
      starttime: '2026-10-24T20:00:00+00:00',
      endtime: '2026-10-24T23:30:00+00:00',
      slot_duration_mins: 30,
      organiser_display_name: 'NBHD Demo',
      organiser_image: null,
      organiser_link: 'https://www.trainlybynbhd.com/c/nbhd-demo',
      organiser_timezone: 'America/New_York',
      raidpal_link: `https://www.trainlybynbhd.com/t/${TRAINLY_ID}`,
      time_table: [
        row(1, '2026-10-24T20:00:00+00:00', 1, { name: 'Comet Kai', id: 'ovltest_comet' }),
        row(2, '2026-10-24T20:30:00+00:00', 1, { name: 'Comet Kai', id: 'ovltest_comet' }),
        // order 3 is a break — Trainly leaves it out.
        row(4, '2026-10-24T21:30:00+00:00', 3, { name: 'Confirmed streamer', id: 'trainly-slot-3' }),
        row(5, '2026-10-24T22:00:00+00:00', 4),
        row(6, '2026-10-24T22:30:00+00:00', 4),
        row(7, '2026-10-24T23:00:00+00:00', 5, {
          name: 'Nova', id: 'nova', image: 'https://static-cdn.jtvnw.net/jtv_user_pictures/nova.png',
        }),
      ],
      ...eventOverrides,
    },
  };
}
