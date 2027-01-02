import "server-only";
import type { Firestore, Transaction } from "firebase-admin/firestore";

/** Is anyone still coming to this booking's call? A group shares one room, so one person cancelling doesn't end it. */
export async function callStillOn(db: Firestore, bookingId: string, room: string | undefined, tx?: Transaction) {
  const own = db.collection("bookings").doc(bookingId);
  const all = db.collection("bookings").where("room", "==", room ?? bookingId);
  const [b, shared] = tx ? [await tx.get(own), await tx.get(all)] : await Promise.all([own.get(), all.get()]);
  const on = (x: FirebaseFirestore.DocumentData | undefined) => !!x && x.status !== "cancelled";
  return on(b.data()) || shared.docs.some((d) => on(d.data()));
}
