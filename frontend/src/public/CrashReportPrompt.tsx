import { useEffect, useState } from 'react';
import { discardCrashReport, onCrashReportOffered, readCrashReport, sendCrashReport } from './crashReport';

type Step = 'ask' | 'sending' | 'sent' | 'failed';

/**
 * Asks, once per failure coilEM did not expect, whether to send a report.
 * Sending happens only on **Send report**; **What is sent** shows the exact
 * report first.
 */
export function CrashReportPrompt() {
  const [reportId, setReportId] = useState<string | null>(null);
  const [step, setStep] = useState<Step>('ask');
  const [shown, setShown] = useState<string | null>(null);

  useEffect(() => onCrashReportOffered((id) => {
    setReportId(id);
    setStep('ask');
    setShown(null);
  }), []);

  useEffect(() => {
    if (step !== 'sent') return undefined;
    const close = window.setTimeout(() => setReportId(null), 4000);
    return () => window.clearTimeout(close);
  }, [step]);

  if (!reportId) return null;
  const send = () => {
    setStep('sending');
    sendCrashReport(reportId).then(() => setStep('sent')).catch(() => setStep('failed'));
  };
  const dismiss = () => {
    void discardCrashReport(reportId);
    setReportId(null);
  };
  const show = () => {
    if (shown !== null) return setShown(null);
    readCrashReport(reportId)
      .then(({ report }) => setShown(JSON.stringify(report, null, 1)))
      .catch(() => setShown('The report is no longer available.'));
    return undefined;
  };

  if (step === 'sent') {
    return <div className="crash-report" role="status"><strong>Report sent. Thank you.</strong></div>;
  }
  return (
    <div className="crash-report" role="alertdialog" aria-label="Send a crash report">
      <strong>coilEM hit a problem it did not expect.</strong>
      {step === 'failed' && <p role="alert">The report could not be sent.</p>}
      <div className="crash-report-actions">
        <button type="button" className="crash-report-send" disabled={step === 'sending'} onClick={send}>
          {step === 'sending' ? 'Sending…' : step === 'failed' ? 'Try again' : 'Send report'}
        </button>
        <button type="button" disabled={step === 'sending'} onClick={dismiss}>Don’t send</button>
        <button type="button" className="crash-report-show" aria-expanded={shown !== null} onClick={show}>What is sent</button>
      </div>
      {shown !== null && <pre tabIndex={0}>{shown}</pre>}
      <p className="crash-report-note">
        Nothing is sent unless you choose to. The full error is in <code>logs/coilem.log</code> in
        coilEM’s data folder, which stays on this computer.
      </p>
    </div>
  );
}
