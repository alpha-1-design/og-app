import { X } from 'lucide-react';
import { useBackClose } from '../../services/backNavigation';
import { APP_NAME, REPO_URL } from '../../config/appInfo';

export type LegalDocumentId = 'terms' | 'privacy';

interface LegalSection {
  heading: string;
  paragraphs?: string[];
  items?: string[];
}

interface LegalDocument {
  title: string;
  summary: string;
  sections: LegalSection[];
}

const EFFECTIVE_DATE = '21 November 2026';

const CONTACT = REPO_URL;

const TERMS: LegalDocument = {
  title: 'Terms of Service',
  summary:
    'These terms cover your use of the OG Android app. They are written to be read: OG is a local-first file manager, gallery, player and reader that runs on your own device.',
  sections: [
    {
      heading: '1. Accepting these terms',
      paragraphs: [
        'By installing or using OG you agree to these terms. If you do not agree, uninstall the app and stop using it.',
        'OG is free software distributed through this repository and, where listed, F-Droid. Using it does not create an account, a subscription or a support contract.',
      ],
    },
    {
      heading: '2. What OG is',
      paragraphs: [
        'OG is a file manager, media gallery, audio and video player, notes app and document reader that runs entirely on your device. There is no OG server, no sign-in and no cloud sync.',
        'Some features depend on your phone and operating system: file formats, codecs, document rendering, wallpaper support and background playback can differ between devices and Android versions.',
      ],
    },
    {
      heading: '3. Your files and your permissions',
      paragraphs: [
        'OG asks for "All files access" so that it can index, open and manage the files you already keep on your phone, including Downloads, Documents, Books and messaging folders. That permission is used only to show and act on your files inside the app.',
        'You are responsible for the files you open, move, rename, share or delete with OG. Deleting a file removes it from your device; OG moves items to its own Trash where it can, but permanent deletion cannot be undone by the developer.',
        'Keep backups of anything you cannot afford to lose. Do not use OG as your only copy of important documents.',
      ],
    },
    {
      heading: '4. Acceptable use',
      items: [
        'Use OG only with files you own or are allowed to access.',
        'Do not use the app to infringe copyright, distribute malware, or access other people’s private data without permission.',
        'Do not attempt to use the app to bypass Android security, device-owner restrictions or another person’s screen lock.',
      ],
    },
    {
      heading: '5. Your content stays yours',
      paragraphs: [
        'OG claims no ownership of your files, notes, images, audio, video or documents, and takes no licence to them. Everything OG indexes or creates stays in your device storage or in the app’s private storage.',
        'Nothing you keep in OG is uploaded to the developer. The only things that leave your device are the ones you explicitly send (for example an issue report email) or the public requests described in the Privacy Policy.',
      ],
    },
    {
      heading: '6. Updates and changes to the app',
      paragraphs: [
        'OG may change over time: features can be added, changed or removed as the app develops. Update checks only read a public release feed and never install anything without your action.',
        'Builds distributed outside a store are signed by the project. Installing a build from an untrusted source is your decision, and the developer cannot vouch for modified copies.',
      ],
    },
    {
      heading: '7. No warranty',
      paragraphs: [
        'OG is provided "as is" and "as available", without warranties of any kind, express or implied, including fitness for a particular purpose, merchantability or non-infringement.',
        'The developer does not guarantee that every file format will open, that playback will work on every device, that no data will be lost, or that the app will be free of bugs.',
      ],
    },
    {
      heading: '8. Limitation of liability',
      paragraphs: [
        'To the maximum extent permitted by law, the developer is not liable for indirect, incidental, special or consequential damages, or for lost data, lost profits or device damage arising from your use of OG.',
        'Where liability cannot be excluded, it is limited to the amount you paid for the app, which is zero.',
      ],
    },
    {
      heading: '9. Third-party components and links',
      paragraphs: [
        'OG is built on open-source libraries and links to external services such as GitHub and F-Droid. Those components and sites have their own licences and terms, and the developer is not responsible for their content or availability.',
      ],
    },
    {
      heading: '10. Ending use',
      paragraphs: [
        'You may stop using OG at any time by uninstalling it. Uninstalling removes the app and its private data from the device; files you saved to shared storage remain until you delete them.',
      ],
    },
    {
      heading: '11. Changes to these terms',
      paragraphs: [
        `These terms may be updated as the app changes. The current version always ships inside the app and is dated ${EFFECTIVE_DATE} or later. Continuing to use OG after an update means you accept the revised terms.`,
      ],
    },
    {
      heading: '12. Contact',
      paragraphs: [
        `Questions about these terms can be raised at ${CONTACT}.`,
      ],
    },
  ],
};

const PRIVACY: LegalDocument = {
  title: 'Privacy Policy',
  summary:
    'OG is local-first by design: no account, no cloud, no analytics, no advertising and no tracking. This policy lists exactly what the app touches on your device and the few moments when data leaves it.',
  sections: [
    {
      heading: '1. The short version',
      items: [
        'OG has no server of its own and no user accounts.',
        'Your files, notes, reading progress and library index stay on your device.',
        'There is no analytics SDK, no advertising SDK and no crash-reporting service that runs on its own.',
        'Data leaves the device only when you choose to send it, or through the public requests described in section 5.',
      ],
    },
    {
      heading: '2. What OG reads on your device',
      paragraphs: [
        'With your permission, OG scans shared storage to build a local index of your files so it can list, search, open and organise them. The index contains names, paths, sizes, dates and basic media metadata such as duration and dimensions.',
        'OG reads file contents only when you open, preview, play, edit, share, extract or convert something. Files are not copied anywhere except where you ask the app to save a result.',
      ],
      items: [
        'All files access: to index and manage files across shared storage.',
        'Photos and videos: to show thumbnails and play media.',
        'Music and audio: to play audio and read embedded artwork and lyrics.',
        'Notifications: to show playback and reminder notifications.',
        'Microphone: only while you record a voice note or custom alarm sound.',
        'Alarms and reminders: to schedule the reminders you create.',
        'Wallpaper: only when you choose to set an image or slideshow as wallpaper.',
      ],
    },
    {
      heading: '3. What is stored on your device',
      items: [
        'The library index, notes, tags, collections and reading or playback progress.',
        'App settings such as theme, reader preferences and privacy switches.',
        'Crash reports captured when the app fails, kept in private app storage.',
        'Temporary files created for previews, extracted archives or edited media.',
      ],
      paragraphs: [
        'All of this lives in the app’s private storage or in files you created. Android removes private app data when you uninstall OG.',
      ],
    },
    {
      heading: '4. What OG never does',
      items: [
        'It does not upload your files, notes, titles, filenames or thumbnails to the developer.',
        'It does not create a profile of you, sell data or share it with advertisers.',
        'It does not run background analytics, attribution or tracking libraries.',
        'It does not read your files for any purpose other than the feature you asked for.',
      ],
    },
    {
      heading: '5. When data can leave the device',
      paragraphs: [
        'These are the only network paths in the app. None of them run without a reason you can see:',
      ],
      items: [
        'Update check: when you tap "Check for updates", the app requests the public release feed from GitHub. The request contains no account, identifier or file information, and GitHub sees your IP address as with any website.',
        'Issue report: when you tap "Create report", the app prepares a text file with the app version, device model, Android version and the last few captured errors, then hands it to your email app. Nothing is sent until you send that email yourself.',
        'Links you open: tapping a link to GitHub, F-Droid or another site opens it in your browser, where that site’s own privacy policy applies.',
        'Sharing: when you share a file, Android’s share sheet passes it to the app you pick. What that app does with it is outside OG’s control.',
        'Incoming files: if you open a file from another app into OG, that app chose to share it with OG; OG only reads what it was given.',
      ],
    },
    {
      heading: '6. No advertising, analytics or tracking',
      paragraphs: [
        'OG contains no advertising SDK, no behavioural analytics, no fingerprinting and no third-party tracking. There is nothing to opt out of because nothing is collected.',
      ],
    },
    {
      heading: '7. Security',
      paragraphs: [
        'Everything OG keeps lives inside its private app storage, protected by Android’s app sandbox. The app can optionally block screenshots and hide sensitive content from notifications and the recent-apps preview.',
        'Files you export, share or save to shared storage leave that sandbox and are protected by your device’s own storage security. Vault items rely on your device’s biometric or screen-lock protection; if you forget a passphrase, the developer cannot recover it.',
      ],
    },
    {
      heading: '8. Children',
      paragraphs: [
        'OG is a general-purpose file tool and is not directed at children. It does not knowingly collect personal information from anyone, including children, because it does not collect personal information at all.',
      ],
    },
    {
      heading: '9. Your control over your data',
      items: [
        'Delete files and folders inside OG, or with any other file manager.',
        'Clear OG’s storage in Android Settings, which removes the index, notes and cached previews.',
        'Uninstall the app to remove its private data entirely.',
        'Delete a prepared issue report before sending it if you change your mind.',
      ],
    },
    {
      heading: '10. Third parties',
      paragraphs: [
        'The only third parties involved are the ones you interact with directly: GitHub for release information and source code, F-Droid for distribution, and your email provider when you send a report. Each of those services has its own privacy policy.',
      ],
    },
    {
      heading: '11. Changes to this policy',
      paragraphs: [
        `If the app’s data behaviour changes, this policy is updated in the same release and the date below changes. The current version is always available inside the app.`,
      ],
    },
    {
      heading: '12. Contact',
      paragraphs: [
        `Privacy questions can be raised at ${CONTACT}.`,
      ],
    },
  ],
};

const LEGAL_DOCUMENTS: Record<LegalDocumentId, LegalDocument> = {
  terms: TERMS,
  privacy: PRIVACY,
};

export function LegalPage({ document, onClose }: { document: LegalDocumentId; onClose: () => void }) {
  const doc = LEGAL_DOCUMENTS[document];
  useBackClose(onClose, true);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={`legal-${document}-title`}
      className="fixed inset-0 z-[75] flex flex-col bg-[var(--bg)] pt-[var(--safe-area-top)] pb-[var(--safe-area-bottom)] pl-[var(--safe-area-left)] pr-[var(--safe-area-right)] text-[var(--text)]"
    >
      <header className="flex flex-none items-center gap-3 border-b border-[var(--border)] px-4 py-2">
        <button
          type="button"
          onClick={onClose}
          aria-label={`Close ${doc.title}`}
          className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-[var(--hover)]"
        >
          <X aria-hidden="true" size={20} />
        </button>
        <h1 id={`legal-${document}-title`} className="min-w-0 flex-1 truncate text-base font-semibold">
          {doc.title}
        </h1>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6">
        <article className="mx-auto w-full max-w-3xl pb-8">
          <p className="text-xs font-medium uppercase tracking-[0.14em] text-[var(--muted-2)]">
            {APP_NAME} · Effective {EFFECTIVE_DATE}
          </p>
          <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">{doc.summary}</p>
          <div className="mt-6 space-y-6">
            {doc.sections.map((section) => (
              <section key={section.heading}>
                <h2 className="text-sm font-semibold">{section.heading}</h2>
                {section.paragraphs?.map((paragraph) => (
                  <p key={paragraph} className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
                    {paragraph}
                  </p>
                ))}
                {section.items && (
                  <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[var(--muted)]">
                    {section.items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </div>
        </article>
      </div>
    </div>
  );
}
