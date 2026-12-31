import { type ImageAsset, type Keyword, Label } from "@viz/api";
import { Settings } from "luxon";
import { rgbaToThumbHash } from "thumbhash";
import { describe, expect, it, vi } from "vitest";
import { createTestExif, createTestImageObject } from "#lib/data/test.js";
import { LabelColours } from "#lib/images/constants.js";
import { ImageTransform } from "#lib/images/vips/vips.js";
import {
    ByteUnit,
    compareByTakenAtDesc,
    convertEXIFDateTime,
    formatAltitude,
    formatBytes,
    formatCoordinates,
    formatMegapixels,
    formatSeconds,
    formatShutterSpeed,
    formatSpeed,
    getByteUnitString,
    getBytesWithUnit,
    getCommonValue,
    getFlashMode,
    getImageLabel,
    getImageMegapixels,
    getLabelColor,
    getSelectionKeywords,
    getTakenAt,
    getThumbhashURL,
    getWhiteBalance,
    isAssetImage,
    parseExifDate
} from "#lib/utils/images.js";

Settings.defaultLocale = "en-ZA";

function keywordFixture(name: string): Keyword {
    const now = new Date().toISOString();
    return {
        uid: `kw-${name}`,
        name,
        created_at: now,
        updated_at: now
    };
}

describe("isAssetImage", () => {
    it("returns true only for objects that carry image_paths", () => {
        expect(isAssetImage(createTestImageObject())).toBe(true);
    });

    it("returns false for non-image entities and non-objects", () => {
        expect(isAssetImage({ uid: "c1", name: "Collection" })).toBe(false);
        expect(isAssetImage(null)).toBe(false);
        expect(isAssetImage(undefined)).toBe(false);
        expect(isAssetImage("an image")).toBe(false);
        expect(isAssetImage(42)).toBe(false);
        expect(isAssetImage([])).toBe(false);
    });
});

describe("convertEXIFDateTime", () => {
    it("parses a colon-separated EXIF datetime", () => {
        const d = convertEXIFDateTime("2006:01:02 15:04:05");
        expect(d.getTime()).toBe(new Date(2006, 0, 2, 15, 4, 5).getTime());
    });
});

describe("parseExifDate", () => {
    it("parses colon-separated datetime as UTC", () => {
        expect(parseExifDate("2006:01:02 15:04:05")?.getTime()).toBe(Date.UTC(2006, 0, 2, 15, 4, 5));
    });

    it("parses dash-separated datetime as UTC", () => {
        expect(parseExifDate("2006-01-02 15:04:05")?.getTime()).toBe(Date.UTC(2006, 0, 2, 15, 4, 5));
    });

    it("parses ISO-ish datetimes with timezone suffix", () => {
        expect(parseExifDate("2006-01-02T15:04:05Z")?.getTime()).toBe(Date.UTC(2006, 0, 2, 15, 4, 5));
    });

    it("parses date-only strings as UTC midnight", () => {
        expect(parseExifDate("2006:01:02")?.getTime()).toBe(Date.UTC(2006, 0, 2));
        expect(parseExifDate("2006-01-02")?.getTime()).toBe(Date.UTC(2006, 0, 2));
    });

    it("strips trailing annotations in parentheses", () => {
        expect(parseExifDate("2006-01-02 10:00:00 (UTC)")?.getTime()).toBe(Date.UTC(2006, 0, 2, 10, 0, 0));
    });

    it("returns undefined for empty, missing, or unparseable input", () => {
        expect(parseExifDate(undefined)).toBeUndefined();
        expect(parseExifDate(null)).toBeUndefined();
        expect(parseExifDate("")).toBeUndefined();
        expect(parseExifDate("not a date")).toBeUndefined();
        expect(parseExifDate("2991-04-132 45:32:11")).toBeUndefined();
    });
});

describe("getTakenAt", () => {
    it("returns a Date object from the taken_at field", () => {
        const asset = createTestImageObject({ taken_at: "2026-05-01T00:00:00Z" });
        expect(getTakenAt(asset).toISOString()).toBe("2026-05-01T00:00:00.000Z");
    });
});

describe("compareByTakenAtDesc", () => {
    it("sorts newer images first", () => {
        const older = createTestImageObject({ uid: "old", taken_at: "2026-01-01T00:00:00Z" });
        const newer = createTestImageObject({ uid: "new", taken_at: "2026-06-01T00:00:00Z" });

        expect(compareByTakenAtDesc(older, newer)).toBeGreaterThan(0);
        expect(compareByTakenAtDesc(newer, older)).toBeLessThan(0);
        expect(compareByTakenAtDesc(older, older)).toBe(0);
    });
});

describe("getBytesWithUnit", () => {
    it("converts to the best-fitting unit", () => {
        expect(getBytesWithUnit(0, 1)).toEqual([0, ByteUnit.B]);
        expect(getBytesWithUnit(1024, 1)).toEqual([1, ByteUnit.KiB]);
        expect(getBytesWithUnit(1536, 1)).toEqual([1.5, ByteUnit.KiB]);
        expect(getBytesWithUnit(1024 ** 2, 1)).toEqual([1, ByteUnit.MiB]);
        expect(getBytesWithUnit(1024 ** 3, 1)).toEqual([1, ByteUnit.GiB]);
    });

    it("respects max precision", () => {
        expect(getBytesWithUnit(1536, 0)).toEqual([2, ByteUnit.KiB]);
    });
});

describe("getByteUnitString", () => {
    it("formats bytes with a unit and locale", () => {
        expect(getByteUnitString(1536, "en-US", 1)).toBe("1.5 KiB");
        expect(getByteUnitString(1536, "en-GB", 1)).toBe("1.5 KiB");
        expect(getByteUnitString(1536, "ja-JP", 1)).toBe("1.5 KiB");
        expect(getByteUnitString(1536, "de", 1)).toBe("1,5 KiB");
        expect(getByteUnitString(1536, "fr", 1)).toBe("1,5 KiB");
        expect(getByteUnitString(1536, "nl", 1)).toBe("1,5 KiB");
        expect(getByteUnitString(1536, "en-ZA", 1)).toBe("1,5 KiB");
        expect(getByteUnitString(1024, "en-US", 1)).toBe("1 KiB");
        expect(getByteUnitString(0, "en-US", 1)).toBe("0 B");
    });
});

describe("formatBytes", () => {
    it("returns null for missing or invalid input", () => {
        expect(formatBytes(undefined)).toBeNull();
        expect(formatBytes(null as unknown as number)).toBeNull();
        expect(formatBytes(NaN)).toBeNull();
    });

    it("formats a byte count", () => {
        vi.stubGlobal("navigator", { ...window.navigator, language: "en-US", languages: ["en-US"] });
        try {
            expect(formatBytes(1536)).toBe("1.5 KiB");
        } finally {
            vi.unstubAllGlobals();
        }
    });
});

describe("formatSeconds", () => {
    it("handles missing and zero values", () => {
        expect(formatSeconds(undefined)).toBeNull();
        expect(formatSeconds(null as unknown as number)).toBeNull();
        expect(formatSeconds(0)).toBe("0s");
    });

    it("formats a duration in narrow units", () => {
        expect(formatSeconds(90)).toBe("0d 0h 1m 30s");
        expect(formatSeconds(3661)).toBe("0d 1h 1m 1s");
    });
});

describe("getImageMegapixels", () => {
    it("returns whole megapixels by default", () => {
        expect(getImageMegapixels(createTestImageObject({ width: 6000, height: 4000 }))).toBe(24);
    });

    it("returns a fixed-point string when precision is requested", () => {
        expect(getImageMegapixels(createTestImageObject({ width: 6000, height: 4000 }), 1)).toBe("24.0");
        expect(getImageMegapixels(createTestImageObject({ width: 6000, height: 4000 }), 2)).toBe("24.00");
    });

    it("clamps negative precision to zero", () => {
        expect(getImageMegapixels(createTestImageObject({ width: 6000, height: 4000 }), -1)).toBe(24);
    });
});

describe("formatMegapixels", () => {
    it("formats a pixel count as megapixels with the given precision", () => {
        expect(formatMegapixels(24_300_000, 1)).toBe("24.3");
        expect(formatMegapixels(12_400_000, 1)).toBe("12.4");
        expect(formatMegapixels(24_300_000)).toBe("24.3");
        expect(formatMegapixels(0, 1)).toBe("0.0");
    });
});

describe("ImageTransform", () => {
    it("includes every output-affecting option in its cache identity", () => {
        const asset = createTestImageObject({
            image_metadata: {
                ...createTestImageObject().image_metadata,
                checksum: "abc",
                file_type: "jpeg"
            }
        });
        const transform = new ImageTransform(asset, {
            width: 100,
            height: 50,
            format: "webp",
            quality: 80,
            rotate: 90,
            flip: "horizontal",
            kernel: "lanczos3",
            bitDepth: 8,
            resizeMode: "dimensions",
            colorSpace: "DisplayP3",
            metadata: "except-camera",
            includeLocation: true
        });
        const etag = transform.etag();
        expect(etag).toContain("abc-");
        expect(etag).toContain("-100x50-webp-80-90-horizontal-lanczos3-8-dimensions-DisplayP3-except-camera-true");
    });

    it("uses defaults and unknown checksum", () => {
        const noChecksum = createTestImageObject({
            image_metadata: {
                ...createTestImageObject().image_metadata,
                checksum: undefined as unknown as string
            }
        });
        const transform = new ImageTransform(noChecksum);
        expect(transform.etag()).toContain("unknown-");
        expect(transform.etag()).toContain("-0x0-");
        expect(transform.etag()).toContain("-85-");
    });

    it("parses the shared transform parameters and legacy aliases", () => {
        const asset = createTestImageObject();
        const transform = ImageTransform.parse(
            asset,
            "/images/abc/file?format=webp&colorSpace=sRGB&metadata=all&includeLocation=false" +
                "&w=100&h=50&quality=80&rotate=-90&bitdepth=16&flip=h&kernel=lanczos3"
        );
        expect(transform.image).toBe(asset);
        expect(transform.format).toBe("webp");
        expect(transform.colorSpace).toBe("sRGB");
        expect(transform.metadata).toBe("all");
        expect(transform.includeLocation).toBe(false);
        expect(transform.width).toBe(100);
        expect(transform.height).toBe(50);
        expect(transform.quality).toBe(80);
        expect(transform.rotate).toBe(-90);
        expect(transform.bitDepth).toBe(16);
        expect(transform.flip).toBe("horizontal");
        expect(transform.kernel).toBe("lanczos3");
        expect(transform.resizeMode).toBe("dimensions");
    });

    it("does not accept numeric boolean query values", () => {
        const transform = ImageTransform.parse(
            createTestImageObject(),
            "/images/abc/file?includeLocation=1&embed_metadata=1"
        );

        expect(transform.includeLocation).toBe(false);
        expect(transform.metadata).toBe("all");
    });

    it("serializes the canonical transform query", () => {
        const transform = new ImageTransform(createTestImageObject(), {
            format: "webp",
            width: 640,
            resizeMode: "long-edge",
            metadata: "all"
        });
        expect(transform.toQueryString()).toBe("format=webp&width=640&resizeMode=long-edge");
    });
});

describe("getImageLabel & getLabelColor", () => {
    it("maps label names to their colours", () => {
        const withLabel = (label: Label) =>
            createTestImageObject({ image_metadata: { ...createTestImageObject().image_metadata, label } });

        expect(getImageLabel(withLabel(Label.Red))).toBe(LabelColours.Red);
        expect(getImageLabel(withLabel(Label.Blue))).toBe(LabelColours.Blue);
        expect(getImageLabel(withLabel(Label.Green))).toBe(LabelColours.Green);
    });

    it("returns null when there is no label or no image", () => {
        const noLabel = createTestImageObject({
            image_metadata: { ...createTestImageObject().image_metadata, label: null }
        });
        expect(getImageLabel(noLabel)).toBeNull();
        expect(getImageLabel(null)).toBeNull();
        expect(getImageLabel(undefined)).toBeNull();
    });

    it("resolves label colours and falls back to transparent", () => {
        expect(getLabelColor("Orange")).toBe(LabelColours.Orange);
        expect(getLabelColor("Missing" as keyof typeof LabelColours)).toBe("transparent");
    });
});

describe("getFlashMode", () => {
    it("returns null for missing flash", () => {
        expect(getFlashMode(undefined)).toBeNull();
        expect(getFlashMode(null as unknown as number)).toBeNull();
    });

    it("resolves known flash codes", () => {
        expect(getFlashMode(0x0)).toBe("Did not fire");
        expect(getFlashMode(0x1)).toBe("Fired");
    });

    it("falls back to the fired bit for unknown codes", () => {
        expect(getFlashMode(0x1000)).toBe("Did not fire");
        expect(getFlashMode(0x1001)).toBe("Fired");
    });
});

describe("getWhiteBalance", () => {
    it("returns null for missing input", () => {
        expect(getWhiteBalance(undefined)).toBeNull();
        expect(getWhiteBalance(null)).toBeNull();
        expect(getWhiteBalance("")).toBeNull();
    });

    it("maps known codes and trims input", () => {
        expect(getWhiteBalance("0")).toBe("Auto");
        expect(getWhiteBalance("1")).toBe("Manual");
        expect(getWhiteBalance(" 0 ")).toBe("Auto");
    });

    it("passes through descriptive strings", () => {
        expect(getWhiteBalance("Tungsten")).toBe("Tungsten");
    });
});

describe("getThumbhashURL", () => {
    it("returns undefined when there is no thumbhash", () => {
        const noThumbhash = createTestImageObject({
            image_metadata: { ...createTestImageObject().image_metadata, thumbhash: undefined }
        });
        expect(getThumbhashURL(noThumbhash)).toBeUndefined();
    });

    it("returns undefined for an invalid base64 thumbhash", () => {
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        try {
            const asset = createTestImageObject({
                image_metadata: { ...createTestImageObject().image_metadata, thumbhash: "!!!" }
            });
            expect(getThumbhashURL(asset)).toBeUndefined();
        } finally {
            warn.mockRestore();
        }
    });

    it("produces a data URL from a valid thumbhash", () => {
        const rgba = new Uint8Array(16 * 16 * 4).fill(255);
        const hash = rgbaToThumbHash(16, 16, rgba);
        const b64 = btoa(String.fromCharCode(...hash));
        const asset = createTestImageObject({
            image_metadata: { ...createTestImageObject().image_metadata, thumbhash: b64 }
        });
        expect(getThumbhashURL(asset)).toMatch(/^data:image\//);
    });
});

describe("formatShutterSpeed", () => {
    it("formats sub-second shutter speeds as fractions", () => {
        expect(formatShutterSpeed(0.002)).toBe("1/500s");
        expect(formatShutterSpeed(0.00625)).toBe("1/160s");
        expect(formatShutterSpeed(0.5)).toBe("1/2s");
        expect(formatShutterSpeed(0.25)).toBe("1/4s");
    });

    it("formats whole and multi-second shutter speeds", () => {
        expect(formatShutterSpeed(1)).toBe("1s");
        expect(formatShutterSpeed(2.5)).toBe("2.5s");
        expect(formatShutterSpeed(30)).toBe("30s");
    });

    it("handles zero and undefined values safely", () => {
        expect(formatShutterSpeed(0)).toBe("0s");
        expect(formatShutterSpeed(undefined)).toBe("");
        expect(formatShutterSpeed(NaN)).toBe("");
    });
});

describe("getSelectionKeywords", () => {
    it("returns empty array when images array is empty", () => {
        expect(getSelectionKeywords([])).toEqual([]);
    });

    it("returns keywords of single image", () => {
        const kws = [keywordFixture("night"), keywordFixture("joburg")];
        const img = createTestImageObject({
            keywords: kws
        });
        expect(getSelectionKeywords([img])).toEqual(kws);
    });

    it("returns empty array for single image with no keywords", () => {
        const img = createTestImageObject({
            keywords: []
        });
        expect(getSelectionKeywords([img])).toEqual([]);
    });

    it("returns all keywords from first selected image when other images have no keywords", () => {
        const kws = ["a", "b", "c", "d"].map(keywordFixture);
        const first = createTestImageObject({
            uid: "img-1",
            keywords: kws
        });
        const others = Array.from({ length: 7 }, (_, i) =>
            createTestImageObject({
                uid: `img-${i + 2}`,
                keywords: []
            })
        );

        expect(getSelectionKeywords([first, ...others])).toEqual(kws);
    });

    it("includes keywords from first image plus overlapping keywords from remaining images", () => {
        const kwMountain = keywordFixture("mountain");
        const kwLake = keywordFixture("lake");
        const kwSunset = keywordFixture("sunset");
        const kwForest = keywordFixture("forest");
        const kwWildlife = keywordFixture("wildlife");

        const img1 = createTestImageObject({
            uid: "img-1",
            keywords: [kwMountain, kwLake]
        });
        const img2 = createTestImageObject({
            uid: "img-2",
            keywords: [kwForest, kwSunset]
        });
        const img3 = createTestImageObject({
            uid: "img-3",
            keywords: [kwSunset, kwWildlife]
        });

        // "mountain" and "lake" from first image
        // "sunset" appears in img2 and img3 (count = 2) -> included
        // "forest" only in img2 (count = 1) -> not included
        // "wildlife" only in img3 (count = 1) -> not included
        expect(getSelectionKeywords([img1, img2, img3])).toEqual([kwMountain, kwLake, kwSunset]);
    });

    it("does not duplicate keywords that appear in first image and also overlap in others", () => {
        const kwNature = keywordFixture("nature");
        const kwLandscape = keywordFixture("landscape");

        const img1 = createTestImageObject({
            uid: "img-1",
            keywords: [kwNature, kwLandscape]
        });
        const img2 = createTestImageObject({
            uid: "img-2",
            keywords: [kwNature]
        });
        const img3 = createTestImageObject({
            uid: "img-3",
            keywords: [kwNature]
        });

        expect(getSelectionKeywords([img1, img2, img3])).toEqual([kwNature, kwLandscape]);
    });

    it("uses primaryImage keywords when primaryImage is not at index 0", () => {
        const kwForest = keywordFixture("forest");
        const kwFog = keywordFixture("fog");

        const withoutKeywords = createTestImageObject({
            uid: "img-empty",
            keywords: []
        });
        const withKeywords = createTestImageObject({
            uid: "img-primary",
            keywords: [kwForest, kwFog]
        });

        // withoutKeywords is at index 0, but withKeywords is passed as primaryImage
        expect(getSelectionKeywords([withoutKeywords, withKeywords], withKeywords)).toEqual([kwForest, kwFog]);
    });
});

describe("getCommonValue", () => {
    it("returns value=undefined and isMixed=false when array is empty", () => {
        expect(getCommonValue<ImageAsset, string>([], (img) => img.uid)).toEqual({
            isMixed: false,
            value: undefined
        });
    });

    it("returns single item value and isMixed=false", () => {
        const img = createTestImageObject({ uid: "one" });
        expect(getCommonValue([img], (i) => i.uid)).toEqual({
            isMixed: false,
            value: "one"
        });
    });

    it("returns common value when all items have the same value", () => {
        const img1 = createTestImageObject({ exif: createTestExif({ make: "Canon" }) });
        const img2 = createTestImageObject({ exif: createTestExif({ make: "Canon" }) });
        expect(getCommonValue([img1, img2], (i) => i.exif?.make)).toEqual({
            isMixed: false,
            value: "Canon"
        });
    });

    it("returns isMixed=true and value=undefined when values differ", () => {
        const img1 = createTestImageObject({ exif: createTestExif({ make: "Canon" }) });
        const img2 = createTestImageObject({ exif: createTestExif({ make: "Nikon" }) });
        expect(getCommonValue([img1, img2], (i) => i.exif?.make)).toEqual({
            isMixed: true,
            value: undefined
        });
    });
});

describe("formatCoordinates", () => {
    it("formats decimal degrees into human-friendly DMS format", () => {
        expect(formatCoordinates("-26.217339", "28.045579")).toBe("26°13′02″ S, 28°02′44″ E");
    });

    it("formats positive latitudes and negative longitudes", () => {
        expect(formatCoordinates("48.856667", "-2.351111")).toBe("48°51′24″ N, 2°21′04″ W");
    });

    it("returns raw string if not decimal coordinates", () => {
        expect(formatCoordinates("26", "28")).toBe("26, 28");
    });

    it("returns empty string if coordinates missing", () => {
        expect(formatCoordinates(null, null)).toBe("");
    });
});

describe("formatAltitude", () => {
    it("appends m to integer altitude", () => {
        expect(formatAltitude("1773.00")).toBe("1773 m");
    });

    it("appends m to decimal altitude", () => {
        expect(formatAltitude("1773.5")).toBe("1773.5 m");
    });

    it("keeps existing unit if present", () => {
        expect(formatAltitude("1773 m")).toBe("1773 m");
    });

    it("returns empty string on empty input", () => {
        expect(formatAltitude("")).toBe("");
        expect(formatAltitude(null)).toBe("");
    });
});

describe("formatSpeed", () => {
    it("translates K to km/h", () => {
        expect(formatSpeed("0.0", "K")).toBe("0 km/h");
        expect(formatSpeed("25.5", "K")).toBe("25.5 km/h");
    });

    it("translates M to mph", () => {
        expect(formatSpeed("60", "M")).toBe("60 mph");
    });

    it("translates N to knots", () => {
        expect(formatSpeed("12", "N")).toBe("12 knots");
    });

    it("defaults to km/h if no ref provided", () => {
        expect(formatSpeed("10")).toBe("10 km/h");
    });

    it("returns empty string on empty speed", () => {
        expect(formatSpeed("")).toBe("");
        expect(formatSpeed(null)).toBe("");
    });
});
