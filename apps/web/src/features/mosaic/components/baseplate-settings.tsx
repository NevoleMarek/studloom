import { importedBaseplateRgb } from "@lego-art/shared";
export function BaseplateSettings({
  size,
  colorId,
  swatches,
  changeLayout,
  changeColor,
}: {
  size: string;
  colorId: number;
  swatches?: Readonly<Record<number, string>>;
  changeLayout: (next: { size: string }) => void;
  changeColor: (id: number) => void;
}) {
  return (
    <>
      {" "}
      <fieldset className="baseplate-options" id="baseplate">
        <legend className="field-label">Baseplate size</legend>
        <div className="radio-segments">
          {["32", "48"].map((value) => (
            <label key={value} className={size === value ? "selected" : ""}>
              <input
                type="radio"
                name="baseplate"
                value={value}
                checked={size === value}
                aria-label={`${value} × ${value} studs`}
                onChange={() => {
                  changeLayout({ size: value });
                }}
              />
              {value} × {value}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="baseplate-colors">
        <legend className="field-label">Baseplate color</legend>
        <div className="color-swatches">
          {(size === "48"
            ? [
                {
                  id: 71,
                  name: "Light bluish gray",
                  rgb: swatches?.[71] ?? importedBaseplateRgb[71],
                },
              ]
            : [
                {
                  id: 15,
                  name: "White",
                  rgb: swatches?.[15] ?? importedBaseplateRgb[15],
                },
                {
                  id: 2,
                  name: "Green",
                  rgb: swatches?.[2] ?? importedBaseplateRgb[2],
                },
              ]
          ).map((color) => (
            <label key={color.id} title={color.name}>
              <input
                type="radio"
                name="baseplate-color"
                aria-label={color.name}
                checked={colorId === color.id}
                onChange={() => changeColor(color.id)}
                style={{ backgroundColor: `#${color.rgb}` }}
              />
              <span>{color.name}</span>
            </label>
          ))}
        </div>
      </fieldset>
    </>
  );
}
