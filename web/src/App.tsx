import { useEffect } from "react";
import { api, ensureShapes } from "./api";
import { LayoutTab } from "./components/LayoutTab";
import { LegalLinks } from "./components/Legal";
import { PlateTab } from "./components/PlateTab";
import { translate } from "./lib/i18n";
import { decodeShare, sharedCode, shareUrl } from "./lib/share";
import { loadProject, project, toProject, useStore } from "./store";

const DRAFT = "gridfinity-studio-draft";

// opens the project of a share link in the URL, if there is one
function openShared() {
  const code = sharedCode();
  if (!code) return false;
  const { set, toast } = useStore.getState();
  const tr = (en: string) => translate(useStore.getState().lang, en);
  decodeShare(code)
    .then(async (d) => {
      await ensureShapes(d.project);   // traced shapes made on another installation are made here too
      set({ plate: d.plate, tab: d.tab ?? "layout", platePreset: null, layoutPreset: null, ...(d.printer ? { printer: d.printer } : {}) });
      loadProject(d.project);
      toast(tr("Opened a shared project"));
    })
    .catch(() => toast(tr("This share link is broken"), "error"))
    .finally(() => history.replaceState(null, "", location.pathname + location.search));
  return true;
}

export function App() {
  const { tab, theme, lang, toasts, schema, me, providers, set, toast } = useStore();
  // a user with an @ came in through Google, the others through GitHub
  const via = providers.find((p) => p.id === (me.user?.includes("@") ? "google" : "github")) ?? providers[0];
  const t = (en: string, vars?: Record<string, string | number>) => translate(lang, en, vars);

  useEffect(() => {
    api.schema().then((schema) => set({ schema })).catch((e) => toast(`Schema: ${e.message}`, "error"));
    api.bins().then((bins) => set({ bins })).catch((e) => toast(`Bins: ${e.message}`, "error"));
    api.printers().then((printers) => set({ printers })).catch(() => {});
    api.me().then((me) => set({ me })).catch(() => {});
    api.providers().then((providers) => set({ providers }));
    // a share link wins over the draft; once the shared project is changed it becomes the draft
    if (openShared()) return;
    // the unsaved work of the last visit (this browser only)
    try {
      const d = JSON.parse(localStorage.getItem(DRAFT) ?? "null");
      if (d) {
        set({ plate: d.plate ?? {}, tab: d.tab ?? "plate", platePreset: d.platePreset ?? null, layoutPreset: d.layoutPreset ?? null });
        const pr = toProject(d.project ?? d.layout);
        void ensureShapes(pr).then(() => loadProject(pr));
      }
    } catch {
      /* no draft */
    }
  }, [set, toast]);

  // a link pasted into the address bar of an open tab only changes the hash
  useEffect(() => {
    const on = () => openShared();
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);

  useEffect(
    () =>
      useStore.subscribe((s) => {
        try {
          localStorage.setItem(DRAFT, JSON.stringify({ plate: s.plate, project: project(), tab: s.tab, platePreset: s.platePreset, layoutPreset: s.layoutPreset }));
        } catch {
          /* storage blocked */
        }
      }),
    [],
  );

  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      localStorage.setItem("lang", lang);
    } catch {
      /* storage blocked */
    }
  }, [lang]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem("theme", theme);
    } catch {
      /* storage blocked */
    }
  }, [theme]);

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <svg viewBox="0 0 16 16" width="22" height="22">
            <rect x="1" y="1" width="6" height="6" rx="1.5" fill="#f5a524" />
            <rect x="9" y="1" width="6" height="6" rx="1.5" fill="currentColor" opacity=".45" />
            <rect x="1" y="9" width="6" height="6" rx="1.5" fill="currentColor" opacity=".45" />
            <rect x="9" y="9" width="6" height="6" rx="1.5" fill="currentColor" opacity=".7" />
          </svg>
          <span>Gridfinity <b>Foundry</b></span>
        </div>
        <nav className="tabs">
          <button className={tab === "plate" ? "on" : ""} onClick={() => set({ tab: "plate" })}>{t("Baseplate")}</button>
          <button className={tab === "layout" ? "on" : ""} onClick={() => set({ tab: "layout" })}>{t("Layout")}</button>
        </nav>
        <div className="top-right">
          <span className="credit">
            {t("plates by")} <a href="https://github.com/yawkat/gridflock" target="_blank" rel="noreferrer">GridFlock</a>
          </span>
          <button
            className="ghost small share"
            title={t("Copy a link to this project: baseplate, all drawers and bins")}
            onClick={async () => {
              const s = useStore.getState();
              const url = await shareUrl({ plate: s.plate, printer: s.printer, tab: s.tab });
              try {
                await navigator.clipboard.writeText(url);
                toast(t("Link copied ({n} characters)", { n: String(url.length) }));
              } catch {
                prompt(t("Copy this link"), url);
              }
            }}
          >
            {t("Share")}
          </button>
          <LegalLinks />
          {me.auth &&
            (me.user ? (
              <span className="account">
                <span className="account-name" title={me.user.includes("@") ? `${t("Signed in with Google")}: ${me.user}` : t("Signed in with GitHub")}>
                  {me.user.includes("@") ? (
                    // Google gives no picture in the header: the first letter instead
                    <span className="avatar-letter">{(me.name ?? me.user).charAt(0).toUpperCase()}</span>
                  ) : (
                    <img src={`https://github.com/${me.user}.png?size=40`} alt="" width={20} height={20} onError={(e) => (e.currentTarget.style.display = "none")} />
                  )}
                  {me.name ?? me.user}
                </span>
                <a href={via?.signout ?? "/oauth2/sign_out?rd=/"}>{t("Sign out")}</a>
              </span>
            ) : (
              // same tab: the unsaved work waits in the draft (localStorage)
              <span className="account">
                {(providers.length ? providers : [{ id: "github", start: "/oauth2/start?rd=/", signout: "" }]).map((p) => (
                  <a key={p.id} className="signin" href={p.start}>{t(p.id === "google" ? "Sign in with Google" : "Sign in with GitHub")}</a>
                ))}
              </span>
            ))}
          <div className="seg small lang">
            {(["de", "en"] as const).map((l) => (
              <button key={l} className={lang === l ? "on" : ""} onClick={() => set({ lang: l })}>{l.toUpperCase()}</button>
            ))}
          </div>
          <button className="icon-btn" title={t("Light / dark")} onClick={() => set({ theme: theme === "dark" ? "light" : "dark" })}>
            {theme === "dark" ? "☀" : "☾"}
          </button>
        </div>
      </header>
      {schema.length === 0 ? <div className="loading">{t("Loading GridFlock…")}</div> : tab === "plate" ? <PlateTab /> : <LayoutTab />}
      <div className="toasts">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`}>{t.text}</div>
        ))}
      </div>
    </div>
  );
}
