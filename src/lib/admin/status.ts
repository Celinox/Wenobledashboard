import type { Subscription, SubscriptionStatus, PaymentPlan, PaymentInstallment } from "./types";

// "En retard" et "En préavis" sont des états dérivés affichés en plus du statut
// enregistré (qui reste piloté explicitement par l'utilisateur : suspendre,
// résilier, terminer...) — évite d'avoir à resynchroniser une colonne de statut
// à chaque changement d'échéance.
export function computeSubscriptionDisplayStatus(
  subscription: Pick<Subscription, "status" | "start_date" | "notice_date">,
  hasLateInstallment: boolean,
  today: string
): SubscriptionStatus {
  if (
    subscription.status === "cancelled" ||
    subscription.status === "terminated" ||
    subscription.status === "completed" ||
    subscription.status === "draft" ||
    subscription.status === "paused"
  ) {
    return subscription.status;
  }
  if (hasLateInstallment) return "late";
  if (subscription.notice_date && subscription.notice_date <= today) return "notice";
  if (subscription.start_date > today) return "upcoming";
  return "active";
}

// Le lien abonnement -> échéances passe désormais par le dossier de paiement
// (payment_plans.subscription_id), pas par une colonne directe sur l'échéance.
export function subscriptionHasLateInstallment(
  plans: { plan: Pick<PaymentPlan, "subscription_id">; installments: Pick<PaymentInstallment, "status">[] }[],
  subscriptionId: string
): boolean {
  return plans.some(
    (p) => p.plan.subscription_id === subscriptionId && p.installments.some((i) => i.status === "late")
  );
}
