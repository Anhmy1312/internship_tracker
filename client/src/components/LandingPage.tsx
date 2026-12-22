interface LandingPageProps {
    onSignIn: () => void;
}

const FEATURES = [
    {
        title: "Track every application",
        body: "Keep company, role, location, deadline, status, notes, and the job link together — searchable and easy to scan.",
    },
    {
        title: "Extract from a JD",
        body: "Paste a job description and let AI draft company, role, location, deadline, and skills. You review and edit before anything is saved.",
    },
    {
        title: "Prep Assistant",
        body: "Ask which deadlines are coming up or what your notes say. The assistant reads only your own tracker data through read-only tools.",
    },
];

const STEPS = [
    {
        number: "01",
        title: "Add an application",
        body: "Type it in manually or paste a JD and review the AI-extracted draft before saving.",
    },
    {
        number: "02",
        title: "Keep it current",
        body: "Update status, search company, role, location, or notes, and sort by deadline or company.",
    },
    {
        number: "03",
        title: "Ask for a quick read",
        body: "Use the Prep Assistant to surface upcoming deadlines and application details from your own tracker.",
    },
];

export function LandingPage({ onSignIn }: LandingPageProps) {
    return (
        <div className="landing">
            <header className="landing-nav">
                <a className="landing-brand" href="#/">
                    Internship Tracker
                </a>

                <button type="button" onClick={onSignIn}>
                    Sign in
                </button>
            </header>

            <main className="landing-main">
                <section className="landing-hero" aria-labelledby="landing-title">
                    <p className="landing-eyebrow">For internship applications</p>
                    <h1 id="landing-title">
                        Keep every application, deadline, and next step in one place.
                    </h1>

                    <p className="landing-lead">
                        A focused tracker for your internship search — with AI that drafts
                        job-description fields and answers questions from your own tracker data.
                    </p>

                    <div className="landing-actions">
                        <button type="button" onClick={onSignIn}>
                            Sign in to your tracker
                        </button>

                        <p className="landing-note">
                            New here? Create an account on the sign-in screen.
                        </p>
                    </div>
                </section>

                <section className="landing-section" aria-labelledby="features-title">
                    <div className="landing-section-head">
                        <p className="landing-eyebrow">What it does</p>
                        <h2 id="features-title">Less spreadsheet, more clarity.</h2>
                    </div>

                    <div className="landing-grid">
                        {FEATURES.map((feature) => (
                            <article className="landing-feature" key={feature.title}>
                                <h3>{feature.title}</h3>
                                <p>{feature.body}</p>
                            </article>
                        ))}
                    </div>
                </section>

                <section className="landing-section" aria-labelledby="steps-title">
                    <div className="landing-section-head">
                        <p className="landing-eyebrow">How it works</p>
                        <h2 id="steps-title">From job description to next step.</h2>
                    </div>
                    <ol className="landing-steps">
                        {STEPS.map((step) => (
                            <li key={step.number}>
                                <span className="landing-step-number">{step.number}</span>
                                <div>
                                    <h3>{step.title}</h3>
                                    <p>{step.body}</p>
                                </div>
                            </li>
                        ))}
                    </ol>
                </section>

                <section className="landing-cta" aria-labelledby="cta-title">
                    <div>
                        <p className="landing-eyebrow">Ready when you are</p>
                        <h2 id="cta-title">Your internship search, organized.</h2>
                    </div>
                    <button type="button" onClick={onSignIn}>
                        Sign in
                    </button>
                </section>
            </main>

            <footer className="landing-footer">
                <p>Internship Tracker — a personal full-stack project.</p>
            </footer>
        </div>
    );
}