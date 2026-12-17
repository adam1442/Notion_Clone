/**
 * CsIndex data model (agent X2). A tolerant, declaration-only view of C# sources: no method bodies, no expressions.
 * All offsets are UTF-16 code-unit offsets into the file text (identical to Monaco's `getOffsetAt`).
 */
export type TypeKind = 'class' | 'record' | 'struct' | 'recordStruct' | 'interface' | 'enum' | 'delegate';
export type MemberKind = 'property' | 'field' | 'method' | 'event' | 'ctor' | 'enumMember' | 'indexer';
export type Access = 'public' | 'internal' | 'protected' | 'private';
/** `declared` = written in source, `generated` = emulated source generator output (CommunityToolkit.Mvvm), `dependency` = DependencyProperty/RoutedEvent registration. */
export type MemberSource = 'declared' | 'generated' | 'dependency';

export interface CsAttribute {
  /** Last segment, without the `Attribute` suffix (`ObservableProperty`). */
  name: string;
  /** Raw text between the parentheses. */
  args: string;
  /** `assembly`, `field`, … when written as `[target: Name]`. */
  target: string;
  start: number;
}

export interface CsParam {
  type: string;
  name: string;
}

export interface CsMember {
  kind: MemberKind;
  name: string;
  /** Property/field/event type text, method return type text, enum underlying type. Empty for constructors. */
  type: string;
  access: Access;
  isStatic: boolean;
  isAbstract: boolean;
  isPartial: boolean;
  required: boolean;
  canRead: boolean;
  canWrite: boolean;
  initOnly: boolean;
  isAsync: boolean;
  /** Attached dependency property (registered with `RegisterAttached`). */
  attached: boolean;
  params: CsParam[];
  attrs: CsAttribute[];
  /** First line of the XML doc `<summary>`. */
  doc: string;
  nameStart: number;
  nameEnd: number;
  source: MemberSource;
  owner: CsType;
}

/** `DataContext = …` assignments found in a member body of a view (code-behind) class. */
export interface DataContextHint {
  kind: 'new' | 'ident' | 'generic';
  text: string;
}

export interface CsType {
  kind: TypeKind;
  name: string;
  /** Namespace + nesting, without generic arity (`App.Views.MainWindow`, `App.Outer.Inner`). */
  fullName: string;
  ns: string;
  generics: string[];
  access: Access;
  isPartial: boolean;
  isStatic: boolean;
  isAbstract: boolean;
  isSealed: boolean;
  bases: string[];
  attrs: CsAttribute[];
  members: CsMember[];
  file: string;
  nameStart: number;
  nameEnd: number;
  /** Offset of the `{` that opens the body, or -1 when the type has no body. */
  bodyStart: number;
  /** Offset of the matching `}`, or -1. */
  bodyEnd: number;
  doc: string;
  parentFull: string;
  primaryParams: CsParam[] | undefined;
  dcHints: DataContextHint[];
  info: CsFileInfo;
}

export interface UsingDecl {
  ns: string;
  alias: string;
  isStatic: boolean;
  isGlobal: boolean;
  /** Whole `using …;` statement. */
  start: number;
  end: number;
}

export interface CsFileInfo {
  path: string;
  usings: UsingDecl[];
  namespaces: string[];
  types: CsType[];
  /** `[assembly: …]` attributes (XmlnsDefinition, InternalsVisibleTo, …). */
  assemblyAttrs: CsAttribute[];
  size: number;
  stamp: string;
}

export interface MemberInfo {
  member: CsMember;
  /** Simple name of the type that declares it (or the builtin type name). */
  declaringName: string;
  inherited: boolean;
}

/** A type merged over all its partial parts. */
export interface TypeInfo {
  fullName: string;
  name: string;
  ns: string;
  kind: TypeKind;
  generics: string[];
  parts: CsType[];
  members: CsMember[];
  bases: string[];
  attrs: CsAttribute[];
  isPartial: boolean;
  isAbstract: boolean;
  isStatic: boolean;
  access: Access;
  doc: string;
  /** The part used for go-to-definition (prefers hand-written files over `*.g.cs`). */
  primary: CsType;
}

export interface CsLocation {
  file: string;
  start: number;
  end: number;
}
