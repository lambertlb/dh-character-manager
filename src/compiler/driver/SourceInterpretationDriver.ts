import type {CompilerDocumentFormat} from '../contracts/browser';
/** The checked-in interpretation manifest schema; normalization reads only source/layout cues. */
export type SourceRole = 'rules' | 'characterSheets';

export interface DriverSource {
  readonly id: string;
  readonly role: SourceRole;
  readonly developmentPath: string;
  readonly pdfSha256?: string;
  readonly publisherPdfUrl?: string;
  readonly publisherPageUrl?: string;
}

export interface DriverRecordSet {
  readonly key: string;
  readonly source?: string;
  readonly region?: string;
  readonly locator: string;
  readonly idRule: string;
  readonly emits: string | readonly string[];
  readonly marker?: string;
  readonly heading?: string;
  readonly startMarker?: string;
  readonly endMarker?: string;
  readonly parent?: string;
  readonly tierPattern?: string;
  readonly stepPattern?: string;
  readonly headingPattern?: string;
  readonly markers?: readonly string[];
  readonly headers?: readonly string[];
  readonly header?: string;
  readonly parentSection?: string;
  readonly tierMarkers?: readonly string[];
  readonly checklistMarker?: string;
}

export type DriverReviewedId = {
  readonly recordSet: string;
  readonly parentName: string;
  readonly id: string;
} & ({ readonly name: string; readonly nameSha256?: never }
  | { readonly name?: never; readonly nameSha256: string; readonly nameMatch: 'name' | 'clause' });

export type DriverSheetLayoutGroup = { readonly headings: readonly string[] }
  | { readonly tierPattern: string; readonly columnCount: number };

export interface DriverSheetLayout {
  readonly pageHeading: string;
  readonly groups: readonly DriverSheetLayoutGroup[];
}

export interface SourceInterpretationDriver {
  readonly schemaVersion: 2;
  readonly rulesVersion: string;
  readonly sources: readonly DriverSource[];
  readonly parser: {
    readonly rulesSourceId: string;
    readonly topLevelHeadings: Readonly<Record<string, string>>;
    readonly recordSets: readonly DriverRecordSet[];
    readonly sheetLayouts?: readonly DriverSheetLayout[];
  };
  readonly identity: {
    readonly slugRule: string;
    readonly reviewedIds: readonly DriverReviewedId[];
    readonly joinKey: string;
    readonly rules: Readonly<Record<string, string>>;
  };
}

export interface CompilerFormatProfile {
 readonly id:CompilerDocumentFormat;readonly role:SourceRole;
 readonly topLevelHeadings:Readonly<Record<string,string>>;
 readonly recordSets:readonly Omit<DriverRecordSet,'source'>[];
 readonly sheetLayouts:readonly DriverSheetLayout[];
}
export interface CompilerFormatDriver {
 readonly schemaVersion:3;readonly rulesVersion:string;readonly profiles:readonly CompilerFormatProfile[];
 readonly identity:SourceInterpretationDriver['identity'];
}
export interface CompilerSourceBinding {readonly sourceId:string;readonly format:CompilerDocumentFormat;readonly pdfSha256:string}

export interface CompilerRecordGrammar {
 readonly rulesVersion:string;readonly identity:SourceInterpretationDriver['identity'];
 readonly parser:Pick<SourceInterpretationDriver['parser'],'topLevelHeadings'|'recordSets'|'sheetLayouts'>;
}
