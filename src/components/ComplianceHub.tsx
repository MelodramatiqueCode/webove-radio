import { useCallback, useEffect, useMemo, useState } from "react";
import { PlaylistReportPanel } from "./PlaylistReportPanel";
import type {
  ComplianceContract,
  ComplianceContractKind,
  ComplianceProfile,
  ExistingLicenseKind,
  PremiseInfo,
  PremiseType,
  User,
} from "../types";
import {
  broadcastStatusLabel,
  canUserApproveCompliance,
  contractStatusLabel,
  getComplianceHints,
} from "../lib/complianceWizard";
import {
  fetchAllComplianceProfilesRemote,
  uploadContractPdfRemote,
} from "../lib/complianceApi";
import {
  downloadContractPdf,
  storeContractPdf,
} from "../lib/contractDownload";
import {
  adminApproveBroadcast,
  adminBlockBroadcast,
  getOrCreateComplianceProfile,
  listComplianceProfiles,
  persistComplianceProfile,
  refreshRecommendations,
} from "../lib/complianceStorage";

type ComplianceHubProps = {
  user: User;
  allUsers: User[];
  onProfileChange: (profile: ComplianceProfile) => void;
  profile: ComplianceProfile;
};

type WizardStep = "premise" | "license" | "summary" | "contracts";

const PREMISE_LABELS: Record<PremiseType, string> = {
  prevadzka: "Prevádzka / obchod",
  hotel_resto: "Hotel / reštaurácia / bar",
  podujatie: "Jednorazové podujatie",
  webove_radio: "Vlastné webové rádio",
};

const EXISTING_LABELS: Record<ExistingLicenseKind, string> = {
  none: "Nemám žiadnu licenciu",
  unknown: "Neviem / overím neskôr",
  joint: "Spoločná licenčná zmluva (SOZA/SLOVGRAM/LITA/SAPA)",
  soza_only: "Len SOZA",
  slovgram_only: "Len SLOVGRAM",
  both_separate: "SOZA aj SLOVGRAM zvlášť",
};

function stepIndex(step: WizardStep): number {
  const order: WizardStep[] = ["premise", "license", "summary", "contracts"];
  return order.indexOf(step);
}

export function ComplianceHub({
  user,
  allUsers,
  onProfileChange,
  profile,
}: ComplianceHubProps) {
  const [step, setStep] = useState<WizardStep>(
    profile.wizardCompletedAt ? "contracts" : "premise",
  );
  const [premise, setPremise] = useState<PremiseInfo>(profile.premise);
  const [existingLicense, setExistingLicense] = useState<ExistingLicenseKind>(
    profile.existingLicense,
  );
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [adminVersion, setAdminVersion] = useState(0);
  const [adminProfiles, setAdminProfiles] = useState<ComplianceProfile[]>([]);
  const [uploadingKind, setUploadingKind] = useState<ComplianceContractKind | null>(
    null,
  );

  const hints = useMemo(() => getComplianceHints(premise), [premise]);
  const isAdmin = canUserApproveCompliance(user);

  useEffect(() => {
    if (!isAdmin) return;
    void (async () => {
      const remote = await fetchAllComplianceProfilesRemote();
      const local = listComplianceProfiles(
        allUsers.filter((u) => u.id !== user.id).map((u) => u.id),
      );
      const byUser = new Map<string, ComplianceProfile>();
      for (const p of [...local, ...remote]) byUser.set(p.userId, p);
      setAdminProfiles([...byUser.values()].filter((p) => p.userId !== user.id));
    })();
  }, [isAdmin, allUsers, user.id, adminVersion]);

  const persist = useCallback(
    async (next: ComplianceProfile) => {
      const { profile: saved } = await persistComplianceProfile(next);
      onProfileChange(saved);
      return saved;
    },
    [onProfileChange],
  );

  const handlePremiseChange = <K extends keyof PremiseInfo>(
    key: K,
    value: PremiseInfo[K],
  ) => {
    setPremise((p) => ({ ...p, [key]: value }));
  };

  const handleSavePremise = () => {
    if (!premise.name.trim() || !premise.city.trim()) {
      setSaveMessage("Vyplňte názov prevádzky a mesto.");
      return;
    }
    const draft = refreshRecommendations({
      ...profile,
      premise,
      existingLicense,
    });
    void persist(draft);
    setSaveMessage(null);
    setStep("license");
  };

  const handleSaveLicense = () => {
    const draft = refreshRecommendations({
      ...profile,
      premise,
      existingLicense,
    });
    void persist(draft);
    setStep("summary");
  };

  const handleCompleteWizard = () => {
    const draft = refreshRecommendations({
      ...profile,
      premise,
      existingLicense,
      wizardCompletedAt: new Date().toISOString(),
    });
    void persist(draft);
    setStep("contracts");
  };

  const handleSubmitForReview = async () => {
    const draft = {
      ...profile,
      premise,
      existingLicense,
      submittedAt: new Date().toISOString(),
      wizardCompletedAt: profile.wizardCompletedAt ?? new Date().toISOString(),
    };
    const saved = await persist(refreshRecommendations(draft));
    setSaveMessage(
      saved.broadcastStatus === "ready_pending" || saved.broadcastStatus === "approved"
        ? "Profil je pripravený — môžete spustiť prehrávanie hudby."
        : "Doplňte všetky povinné zmluvy pred odoslaním.",
    );
  };

  const updateContract = (
    kind: ComplianceContract["kind"],
    patch: Partial<ComplianceContract>,
  ) => {
    const nextContracts = profile.contracts.map((c) =>
      c.kind === kind ? { ...c, ...patch } : c,
    );
    const draft = refreshRecommendations({
      ...profile,
      premise,
      existingLicense,
      contracts: nextContracts,
    });
    void persist(draft);
  };

  const markSigned = (kind: ComplianceContract["kind"]) => {
    updateContract(kind, {
      status: "signed",
      signedAt: new Date().toISOString(),
    });
  };

  const handlePdfUpload = async (
    kind: ComplianceContractKind,
    file: File | null,
  ) => {
    if (!file) return;
    if (
      !file.name.toLowerCase().endsWith(".pdf") &&
      file.type !== "application/pdf"
    ) {
      setSaveMessage("Nahrajte súbor vo formáte PDF.");
      return;
    }
    setUploadingKind(kind);
    try {
      await storeContractPdf(user.id, kind, file);
      const { synced } = await uploadContractPdfRemote(user.id, kind, file);
      updateContract(kind, { fileName: file.name, hasPdf: true });
      setSaveMessage(
        synced
          ? "PDF uložené lokálne aj na serveri."
          : "PDF uložené lokálne (server nedostupný — použite npm run dev:full).",
      );
    } finally {
      setUploadingKind(null);
    }
  };

  const handleAdminApprove = async (targetUserId: string) => {
    const target = getOrCreateComplianceProfile(targetUserId);
    const approved = adminApproveBroadcast(target, user.id);
    await persistComplianceProfile({ ...approved, broadcastStatus: "approved" });
    setSaveMessage(`Profil ${targetUserId} schválený.`);
    setAdminVersion((v) => v + 1);
  };

  const handleAdminBlock = async (targetUserId: string) => {
    const target = getOrCreateComplianceProfile(targetUserId);
    await persistComplianceProfile(adminBlockBroadcast(target));
    setSaveMessage(`Profil ${targetUserId} zablokovaný.`);
    setAdminVersion((v) => v + 1);
  };

  const requiredContracts = profile.contracts.filter((c) =>
    profile.recommendations.some((r) => r.required && r.id === c.kind),
  );

  const signedCount = requiredContracts.filter(
    (c) => c.status === "signed" || c.status === "verified",
  ).length;

  return (
    <section className="compliance-panel">
      <header className="compliance-panel__header">
        <div>
          <h2 className="compliance-panel__title">Licencie a zmluvy</h2>
          <p className="compliance-panel__subtitle">
            SOZA, SLOVGRAM a zmluvy platformy — všetko pod jednou strechou
          </p>
        </div>
        <div
          className={`compliance-badge compliance-badge--${profile.broadcastStatus}`}
        >
          {broadcastStatusLabel(profile.broadcastStatus)}
        </div>
      </header>

      {saveMessage && (
        <p className="compliance-panel__message" role="status">
          {saveMessage}
        </p>
      )}

      <nav className="compliance-steps" aria-label="Kroky sprievodcu">
        {(
          [
            ["premise", "Prevádzka"],
            ["license", "Licencie"],
            ["summary", "Prehľad"],
            ["contracts", "Zmluvy"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`compliance-steps__btn ${
              step === id ? "compliance-steps__btn--active" : ""
            } ${stepIndex(id) <= stepIndex(step) ? "compliance-steps__btn--done" : ""}`}
            onClick={() => setStep(id)}
          >
            {label}
          </button>
        ))}
      </nav>

      {step === "premise" && (
        <div className="compliance-card">
          <h3 className="compliance-card__title">1. Prevádza / organizácia</h3>
          <div className="compliance-form">
            <label className="compliance-field">
              <span>Názov prevádzky alebo stanice</span>
              <input
                type="text"
                value={premise.name}
                onChange={(e) => handlePremiseChange("name", e.target.value)}
                placeholder="napr. Hotel Tatra — lobby"
              />
            </label>
            <label className="compliance-field">
              <span>Mesto</span>
              <input
                type="text"
                value={premise.city}
                onChange={(e) => handlePremiseChange("city", e.target.value)}
                placeholder="Bratislava"
              />
            </label>
            <label className="compliance-field">
              <span>Typ prevádzky</span>
              <select
                value={premise.type}
                onChange={(e) =>
                  handlePremiseChange("type", e.target.value as PremiseType)
                }
              >
                {Object.entries(PREMISE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="compliance-field compliance-field--inline">
              <input
                type="checkbox"
                checked={premise.usesReproducedMusic}
                onChange={(e) =>
                  handlePremiseChange("usesReproducedMusic", e.target.checked)
                }
              />
              <span>Prehrávam reprodukovanú hudbu (MP3, stream, nie len živá kapela)</span>
            </label>
            <label className="compliance-field compliance-field--inline">
              <input
                type="checkbox"
                checked={premise.usesOnlineStream}
                onChange={(e) =>
                  handlePremiseChange("usesOnlineStream", e.target.checked)
                }
              />
              <span>Vlastný online stream / webové rádio</span>
            </label>
            <label className="compliance-field">
              <span>Výmera prevádzky (m², voliteľné)</span>
              <input
                type="number"
                min={1}
                value={premise.areaM2 ?? ""}
                onChange={(e) =>
                  handlePremiseChange(
                    "areaM2",
                    e.target.value ? Number(e.target.value) : undefined,
                  )
                }
                placeholder="120"
              />
            </label>
          </div>
          <div className="compliance-card__actions">
            <button type="button" className="play-all-btn" onClick={handleSavePremise}>
              Ďalej — existujúce licencie
            </button>
          </div>
        </div>
      )}

      {step === "license" && (
        <div className="compliance-card">
          <h3 className="compliance-card__title">2. Existujúce licencie</h3>
          <p className="compliance-panel__hint">
            Ak už máte zmluvu u SOZA alebo SLOVGRAM, vyberte príslušnú možnosť.
            Pre prevádzky odporúčame spoločnú licenciu cez Dohodu o spoločnej správe.
          </p>
          <div className="compliance-options">
            {(Object.entries(EXISTING_LABELS) as [ExistingLicenseKind, string][]).map(
              ([value, label]) => (
                <label key={value} className="compliance-option">
                  <input
                    type="radio"
                    name="existingLicense"
                    checked={existingLicense === value}
                    onChange={() => setExistingLicense(value)}
                  />
                  <span>{label}</span>
                </label>
              ),
            )}
          </div>
          <div className="compliance-card__actions">
            <button type="button" className="ghost-btn" onClick={() => setStep("premise")}>
              Späť
            </button>
            <button type="button" className="play-all-btn" onClick={handleSaveLicense}>
              Ďalej — prehľad požiadaviek
            </button>
          </div>
        </div>
      )}

      {step === "summary" && (
        <div className="compliance-card">
          <h3 className="compliance-card__title">3. Prehľad požiadaviek</h3>
          <ul className="compliance-rec-list">
            {profile.recommendations.map((rec) => (
              <li key={rec.id} className="compliance-rec-item">
                <div className="compliance-rec-item__head">
                  <strong>{rec.title}</strong>
                  <span className="compliance-rec-item__provider">{rec.provider}</span>
                </div>
                <p>{rec.summary}</p>
                {rec.externalUrl && (
                  <a
                    href={rec.externalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="compliance-link"
                  >
                    Oficiálny web →
                  </a>
                )}
              </li>
            ))}
          </ul>
          {hints.length > 0 && (
            <div className="compliance-hints">
              <p className="compliance-hints__title">Upozornenia</p>
              <ul>
                {hints.map((h) => (
                  <li key={h}>{h}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="compliance-card__actions">
            <button type="button" className="ghost-btn" onClick={() => setStep("license")}>
              Späť
            </button>
            <button type="button" className="play-all-btn" onClick={handleCompleteWizard}>
              Pokračovať na zmluvy
            </button>
          </div>
        </div>
      )}

      {step === "contracts" && (
        <div className="compliance-card">
          <h3 className="compliance-card__title">4. Zmluvy a podpis</h3>
          <p className="compliance-panel__hint">
            Po podpise označte zmluvu ako podpísanú. Admin môže stav overiť. Platforma
            nenahrádza oficiálne vystavenie licencie u SOZA/SLOVGRAM — vedie proces a archív.
          </p>
          <p className="compliance-progress">
            Podpísané: {signedCount} / {requiredContracts.length}
          </p>
          <ul className="compliance-contract-list">
            {requiredContracts.map((contract) => {
              const rec = profile.recommendations.find((r) => r.id === contract.kind);
              return (
                <li key={contract.kind} className="compliance-contract">
                  <div className="compliance-contract__head">
                    <div>
                      <strong>{rec?.title ?? contract.kind}</strong>
                      <span className="compliance-contract__status">
                        {contractStatusLabel(contract.status)}
                      </span>
                    </div>
                    {rec?.externalUrl && (
                      <a
                        href={rec.externalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="compliance-link"
                      >
                        Formulár
                      </a>
                    )}
                  </div>
                  <label className="compliance-field">
                    <span>Referencia / číslo zmluvy</span>
                    <input
                      type="text"
                      value={contract.referenceNumber ?? ""}
                      onChange={(e) =>
                        updateContract(contract.kind, {
                          referenceNumber: e.target.value,
                        })
                      }
                      placeholder="napr. SOZA-2026-0042"
                    />
                  </label>
                  <label className="compliance-field">
                    <span>Poznámka</span>
                    <input
                      type="text"
                      value={contract.notes ?? ""}
                      onChange={(e) =>
                        updateContract(contract.kind, { notes: e.target.value })
                      }
                      placeholder="Kde je uložený originál PDF"
                    />
                  </label>
                  <label className="compliance-field">
                    <span>PDF zmluvy (max 5 MB)</span>
                    <input
                      type="file"
                      accept="application/pdf,.pdf"
                      disabled={uploadingKind === contract.kind}
                      onChange={(e) => {
                        const file = e.target.files?.[0] ?? null;
                        void handlePdfUpload(contract.kind, file);
                        e.target.value = "";
                      }}
                    />
                    {contract.fileName && (
                      <span className="compliance-contract__file">
                        {contract.fileName}
                        {contract.hasPdf ? " ✓" : ""}
                      </span>
                    )}
                  </label>
                  <div className="compliance-contract__actions">
                    {(contract.hasPdf || contract.fileName) && (
                      <button
                        type="button"
                        className="ghost-btn"
                        onClick={() =>
                          void downloadContractPdf(
                            user.id,
                            contract.kind,
                            contract.fileName,
                          )
                        }
                      >
                        Stiahnuť PDF
                      </button>
                    )}
                    {contract.status !== "signed" && contract.status !== "verified" && (
                      <button
                        type="button"
                        className="play-all-btn play-all-btn--sm"
                        onClick={() => markSigned(contract.kind)}
                      >
                        Potvrdiť podpis
                      </button>
                    )}
                    {contract.signedAt && (
                      <span className="compliance-contract__date">
                        Podpísané:{" "}
                        {new Date(contract.signedAt).toLocaleDateString("sk-SK")}
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="compliance-card__actions">
            <button type="button" className="ghost-btn" onClick={() => setStep("summary")}>
              Späť na prehľad
            </button>
            <button type="button" className="play-all-btn" onClick={() => void handleSubmitForReview()}>
              Odoslať profil na schválenie
            </button>
          </div>
        </div>
      )}

      <PlaylistReportPanel userId={user.id} />

      {isAdmin && adminProfiles.length > 0 && (
        <div className="compliance-card compliance-card--admin">
          <h3 className="compliance-card__title">Schvaľovanie prevádzok (admin)</h3>
          <ul className="compliance-admin-list">
            {adminProfiles.map((p) => {
              const u = allUsers.find((x) => x.id === p.userId);
              return (
                <li key={p.userId} className="compliance-admin-item">
                  <div>
                    <strong>{u?.name ?? p.userId}</strong>
                    <span>{p.premise.name || "—"}</span>
                    <span className="compliance-admin-item__status">
                      {broadcastStatusLabel(p.broadcastStatus)}
                    </span>
                  </div>
                  <div className="compliance-admin-item__actions">
                    <button
                      type="button"
                      className="play-all-btn play-all-btn--sm"
                      onClick={() => void handleAdminApprove(p.userId)}
                    >
                      Schváliť
                    </button>
                    <button
                      type="button"
                      className="ghost-btn ghost-btn--danger"
                      onClick={() => void handleAdminBlock(p.userId)}
                    >
                      Blokovať
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {isAdmin && adminProfiles.length === 0 && (
        <p className="compliance-panel__hint compliance-panel__hint--admin">
          Ostatní používatelia ešte nemajú uložený licenčný profil.
        </p>
      )}
    </section>
  );
}
