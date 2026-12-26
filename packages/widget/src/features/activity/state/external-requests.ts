import { Option } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";

import { walletScopeOwnerKey } from "../../../domain/wallet/wallet-scope";
import { pendingExternalRequestsAtom } from "../../../resources/pending-external-requests/pending-external-requests";
import { widgetConfigFieldAtom } from "../../../runtime/widget-config";
import type { ExternalRequestsSnapshot } from "../../../services/external-requests/external-requests";
import { canTrackExternalRequests } from "../../../services/wallet/external-provider";
import { presentationClockAtom } from "../../../shared/effect/presentation-clock";
import { walletScopeAtom } from "../../wallet/index";
import {
  countExternalRequests,
  noExternalProgress,
} from "../model/external-requests";

/** Whether the host wallet, as configured now, tracks its requests. */
export const tracksExternalRequestsAtom = Atom.make((get) =>
  canTrackExternalRequests(get(widgetConfigFieldAtom("externalProviders")))
).pipe(Atom.withLabel("tracksExternalRequestsAtom"));

/**
 * The connected wallet's External Requests; null until first read, and for a
 * host wallet that tracks none.
 */
export const externalRequestsAtom = Atom.make(
  (get): ExternalRequestsSnapshot | null => {
    const scope = get(walletScopeAtom);
    if (!scope || !get(tracksExternalRequestsAtom)) return null;
    return Option.getOrNull(
      AsyncResult.value(
        get(pendingExternalRequestsAtom(walletScopeOwnerKey(scope)))
      )
    );
  }
).pipe(Atom.withLabel("externalRequestsAtom"));

/** The host's progress on its requests, for the rows and the receipt. */
export const externalProgressAtom = Atom.make(
  (get) => get(externalRequestsAtom)?.progress ?? noExternalProgress
).pipe(Atom.withLabel("externalProgressAtom"));

/** How many requests wait in the host or can continue; null without any. */
export const externalRequestsCountAtom = Atom.make((get) => {
  const requests = get(externalRequestsAtom);
  const presentationTime = get(presentationClockAtom);
  if (!requests || !presentationTime) return null;
  const count = countExternalRequests(requests, presentationTime.now);
  return count.total === 0 ? null : count;
}).pipe(Atom.withLabel("externalRequestsCountAtom"));
