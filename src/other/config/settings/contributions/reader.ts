import { registerSettingsContribution } from "../../SettingsContributions";
import {
    settingsCheckboxField,
    settingsHint,
    settingsNumberField,
    settingsPanel,
    settingsSelectField
} from "../settings-contribution-ui";

export const registerReaderSettingsContribution = (): (() => void) =>
    registerSettingsContribution({
        id: "reader",
        label: "Reader",
        order: 60,
        requiresView: "viewer",
        render: () =>
            settingsPanel("reader", "Reader", [
                settingsNumberField("Default zoom (%)", "views.reader.zoomPercent", {
                    min: "50",
                    max: "300",
                    step: "10",
                    placeholder: "100"
                }),
                settingsCheckboxField("Wrap long lines", "views.reader.wrapLongLines"),
                settingsHint("Default mode for opened images (SVG/XML still open as text; SVG preview stays available in Interpret)."),
                settingsSelectField("Images open as", "views.reader.imageDefaultMode", [
                    ["preview", "Image preview"],
                    ["hex", "Hex editor"]
                ]),
                settingsHint("Default encoding for the text editor and hex text preview. Auto detects UTF-8 first, then Windows-1251 / Latin-1."),
                settingsSelectField("Text encoding", "views.reader.textEncoding", [
                    ["auto", "Auto (UTF-8 detection)"],
                    ["utf-8", "UTF-8"],
                    ["latin1", "Latin-1 / ASCII"],
                    ["windows-1251", "Windows-1251"]
                ]),
                settingsHint("Keyboard layout hint (inputmode) for the CWSP-document text editor. You can also switch it from the editor's bottom bar."),
                settingsSelectField("Text editor input mode", "views.reader.inputMode", [
                    ["", "Auto (device default)"],
                    ["none", "None"],
                    ["text", "Text"],
                    ["decimal", "Decimal"],
                    ["numeric", "Numeric"],
                    ["tel", "Telephone"],
                    ["search", "Search"],
                    ["email", "Email"],
                    ["url", "URL"]
                ])
            ])
    });
