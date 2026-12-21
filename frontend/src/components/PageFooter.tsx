
import { BookOpen, Sparkles, ArrowUpRight } from "lucide-react";
import "./PageFooter.css";

export default function PageFooter() {
  return (
    <footer className="sf-site-footer">
      <div className="sf-footer-inner">
        <div className="sf-footer-main">
          {/* Brand */}
          <div className="sf-footer-brand">
            <div className="sf-footer-brand-row">
              <div className="sf-footer-logo">
                <BookOpen size={23} strokeWidth={1.8} />
              </div>

              <div>
                <h2>ScholarFlow</h2>
                <span className="sf-footer-overline">
                  THE RESEARCH DESK
                </span>
              </div>
            </div>

            <p className="sf-footer-description">
              A thoughtful workspace for discovering literature,
              understanding evidence, and moving research forward.
            </p>
          </div>

          {/* Workflow */}
          <div className="sf-footer-workflow">
            <span className="sf-footer-heading">YOUR WORKFLOW</span>

            <div className="sf-footer-step">
              <span className="sf-footer-step-number">01</span>
              <span>Discover literature</span>
              <ArrowUpRight size={14} />
            </div>

            <div className="sf-footer-step">
              <span className="sf-footer-step-number">02</span>
              <span>Analyse research</span>
              <ArrowUpRight size={14} />
            </div>

            <div className="sf-footer-step">
              <span className="sf-footer-step-number">03</span>
              <span>Compare evidence</span>
              <ArrowUpRight size={14} />
            </div>
          </div>

          {/* Tagline */}
          <div className="sf-footer-note">
            <div className="sf-footer-note-icon">
              <Sparkles size={18} />
            </div>

            <span className="sf-footer-heading">
              BUILT FOR CURIOUS MINDS
            </span>

            <h3>
              Better questions.
              <br />
              <span>Stronger research.</span>
            </h3>

            <p>Every paper has a story. Find the evidence.</p>
          </div>
        </div>

        {/* Bottom bar */}
       <div className="sf-footer-bottom">
  <p>
    © 2026 ScholarFlow AI.
    <span> Built for thoughtful research.</span>
  </p>

  <div className="sf-footer-bottom-right">
    <span>READ</span>
    <i />
    <span>REFLECT</span>
    <i />
    <span>RECORD</span>
  </div>
</div>
      </div>
    </footer>
  );
}
