import "./PartnerLogoTicker.css";

// Crop coordinates are in source pixels. This trims the artwork's padding
// without changing the files used elsewhere on the site.
type PartnerLogo = readonly [
  name: string, file: string, imageWidth: number, imageHeight: number,
  crop: readonly [x: number, y: number, width: number, height: number],
  ink?: "light",
];

const partnerLogos: readonly PartnerLogo[] = [
  ["AIMST University", "AIMST-removebg-preview.png", 417, 209, [108, 13, 199, 173]],
  ["Asia Pacific University", "apu-removebg-preview.png", 300, 150, [7, 27, 279, 98]],
  ["Brickfields Asia College", "BAC.png", 300, 200, [12, 78, 274, 55]],
  ["Beacon International College", "beacon-removebg-preview.png", 300, 150, [8, 21, 288, 111]],
  ["Business and Hotel Management School", "BHMS-removebg-preview.png", 300, 150, [15, 18, 270, 116]],
  ["Claz'room College", "Clazroom_New-College-Logo-Code-scaled.png", 2560, 729, [45, 37, 2470, 648]],
  ["Curtin University Malaysia", "curtin-removebg-preview.png", 707, 353, [149, 108, 501, 142], "light"],
  ["Dasein Academy of Art", "Dasein-removebg-preview.png", 300, 150, [17, 34, 264, 82]],
  ["First City University College", "FCUC-Logo.png", 2500, 1013, [55, 22, 2389, 969]],
  ["University of Greenwich", "greenwich-removebg-preview.png", 300, 150, [23, 43, 249, 64]],
  ["HELP University", "Help Uni.png", 842, 424, [37, 51, 768, 342]],
  ["Heriot-Watt University", "Heriot-Watt-removebg-preview.png", 300, 150, [67, 22, 165, 116]],
  ["IMU University", "IMU_University_Malaysia.png", 1280, 574, [0, 0, 1280, 574]],
  ["INTI International University and Colleges", "INTI-logo-Featured-image-removebg-preview.png", 812, 307, [142, 79, 527, 155]],
  ["La Trobe University", "La_Trobe_logo_-removebg-preview.png", 533, 468, [55, 56, 422, 356]],
  ["Le Cordon Bleu Malaysia", "Le-Corden-Bleu-Malaysia-01-1.png", 1250, 625, [75, 154, 1100, 317]],
  ["MAHSA University", "MAHSA-removebg-preview.png", 300, 150, [14, 26, 274, 100]],
  ["Manipal University College Malaysia", "Manipal_Melaka-removebg-preview.png", 840, 218, [18, 38, 804, 173]],
  ["Malaysian Institute of Art", "MIA-removebg-preview.png", 300, 150, [21, 10, 246, 128]],
  ["Multimedia University", "mmu-removebg-preview.png", 300, 150, [12, 25, 288, 100]],
  ["Newcastle University", "newcastle-removebg-preview.png", 871, 286, [0, 0, 871, 286]],
  ["Nilai University", "nilai-removebg-preview.png", 300, 150, [82, 46, 146, 67]],
  ["University of Nottingham Malaysia", "nottingham-removebg-preview.png", 707, 353, [300, 109, 389, 195]],
  ["Peninsula College", "Peninsular-College-Logo-removebg-preview.png", 300, 200, [0, 56, 300, 88]],
  ["PSB Academy", "PS吧.png", 525, 380, [0, 0, 525, 380]],
  ["Raffles College of Higher Education", "Raflles-removebg-preview.png", 300, 150, [13, 17, 273, 127]],
  ["University of Reading Malaysia", "Reading-Malaysia-removebg-preview.png", 707, 353, [104, 94, 499, 165]],
  ["Rosewood International College", "Rosewood.jpg", 447, 447, [52, 122, 345, 180], "light"],
  ["SEGi College Subang Jaya", "segi-subang-01.png", 1250, 625, [184, 169, 883, 302]],
  ["SEGi University", "SEGI-UNI-removebg-preview.png", 300, 150, [13, 10, 241, 131]],
  ["University of Southampton Malaysia", "Southampton-Malaysia-removebg-preview.png", 707, 353, [104, 112, 499, 129]],
  ["Sunway University", "Sunway-removebg-preview.png", 746, 334, [17, 35, 713, 287]],
  ["Swinburne University of Technology", "Swinburne-Logo-removebg-preview.png", 707, 353, [187, 101, 155, 159], "light"],
  ["Taylor's University", "Taylor-removebg-preview.png", 300, 150, [24, 33, 255, 95]],
  ["The One Academy", "the_one-removebg-preview.png", 300, 150, [22, 50, 260, 49]],
  ["University of Cyberjaya", "UOC.png", 713, 186, [6, 8, 701, 170]],
  ["University of Wollongong Malaysia", "uow_new_logo-01-removebg-preview.png", 707, 353, [160, 44, 374, 261]],
  ["Xiamen University Malaysia", "xiamen-removebg-preview.png", 707, 353, [80, 23, 585, 295]],
  ["Xi’an Jiaotong-Liverpool University", "xi_an-removebg-preview.png", 300, 150, [18, 49, 264, 52]],
  ["YTL International College of Hotel Management", "ytl-removebg-preview.png", 300, 150, [64, 8, 173, 129]],
];

function LogoRow({ copy = false }: { copy?: boolean }) {
  return (
    <ul className="partner-ticker-row" role="list" aria-hidden={copy || undefined}>
      {partnerLogos.map(([name, file, imageWidth, imageHeight, [x, y, width, height], ink]) => (
        <li key={file}>
          <span className="partner-ticker-mark" style={{
            aspectRatio: `${width} / ${height}`,
            width: `min(calc(var(--partner-mark-height) * ${width / height}), var(--partner-mark-width))`,
          }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              alt={copy ? "" : name}
              src={`/images/partner-logos/${encodeURIComponent(file)}`}
              width={imageWidth}
              height={imageHeight}
              loading="lazy"
              decoding="async"
              data-ink={ink || "dark"}
              style={{
                width: `${imageWidth / width * 100}%`,
                insetInlineStart: `${-x / width * 100}%`,
                top: `${-y / height * 100}%`,
              }}
            />
          </span>
        </li>
      ))}
    </ul>
  );
}

export function PartnerLogoTicker({ label, pauseLabel }: { label: string; pauseLabel: string }) {
  return (
    <div className="partner-ticker">
      <svg width="0" height="0" className="partner-ticker-filters" aria-hidden="true">
        <defs>
          <filter id="partner-dark-ink" colorInterpolationFilters="sRGB">
            <feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  -.68 -2.3 -.22 0 3.16" />
            <feComposite in2="SourceAlpha" operator="in" />
          </filter>
          <filter id="partner-light-ink" colorInterpolationFilters="sRGB">
            <feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  .62 2.07 .21 0 -.93" />
            <feComposite in2="SourceAlpha" operator="in" />
          </filter>
        </defs>
      </svg>
      <input className="partner-ticker-toggle" id="partner-ticker-paused" type="checkbox" aria-label={pauseLabel} />
      <div className="partner-ticker-window" role="region" aria-label={label} tabIndex={0}>
        <div className="partner-ticker-track">
          <LogoRow />
          <LogoRow copy />
        </div>
      </div>
      <label className="partner-ticker-control" htmlFor="partner-ticker-paused" title={pauseLabel} aria-hidden="true">
        <span />
      </label>
    </div>
  );
}
