import type { PackageHit } from './nugetApi';

/** OFFLINE DEMO DATA — used when nuget.org is unreachable (browser preview / CORS). Clearly labelled in the UI. */
const P = (id: string, version: string, authors: string, downloads: number, description: string, versions: string[], verified = true): PackageHit => ({ id, version, authors, totalDownloads: downloads, description, versions, verified });

export const MOCK_PACKAGES: readonly PackageHit[] = [
  P('Newtonsoft.Json', '13.0.3', 'James Newton-King', 5_100_000_000, 'Json.NET is a popular high-performance JSON framework for .NET', ['13.0.3', '13.0.2', '13.0.1', '12.0.3', '11.0.2']),
  P('Serilog', '4.2.0', 'Serilog Contributors', 2_300_000_000, 'Simple .NET logging with fully-structured events', ['4.2.0', '4.1.0', '4.0.2', '3.1.1', '2.12.0']),
  P('Serilog.Sinks.Console', '6.0.0', 'Serilog Contributors', 1_900_000_000, 'A Serilog sink that writes log events to the console/terminal.', ['6.0.0', '5.0.1', '4.1.0']),
  P('Microsoft.Extensions.DependencyInjection', '9.0.0', 'Microsoft', 4_000_000_000, 'Default implementation of dependency injection for Microsoft.Extensions.DependencyInjection.', ['9.0.0', '8.0.1', '8.0.0', '6.0.1']),
  P('Microsoft.Extensions.Logging', '9.0.0', 'Microsoft', 3_800_000_000, 'Logging infrastructure default implementation for Microsoft.Extensions.Logging.', ['9.0.0', '8.0.1', '8.0.0']),
  P('Microsoft.EntityFrameworkCore', '9.0.0', 'Microsoft', 2_000_000_000, 'Entity Framework Core is a modern object-database mapper for .NET.', ['9.0.0', '8.0.11', '8.0.0', '7.0.20']),
  P('Dapper', '2.1.35', 'Sam Saffron, Marc Gravell, Nick Craver', 800_000_000, 'A high performance Micro-ORM supporting SQL Server, MySQL, Sqlite, SqlCE, Firebird etc.', ['2.1.35', '2.1.28', '2.0.151']),
  P('xunit', '2.9.2', 'jnewkirk, bradwilson', 1_100_000_000, 'xUnit.net is a free, open source, community-focused unit testing tool for .NET.', ['2.9.2', '2.9.0', '2.8.1', '2.5.3']),
  P('Moq', '4.20.72', 'Daniel Cazzulino, kzu', 1_500_000_000, 'Moq is the most popular and friendly mocking framework for .NET.', ['4.20.72', '4.20.70', '4.18.4']),
  P('FluentAssertions', '8.0.1', 'Dennis Doomen, Jonas Nyrup', 700_000_000, 'A very extensive set of extension methods that allow you to specify the expected result of a unit test.', ['8.0.1', '7.0.0', '6.12.2']),
  P('AutoMapper', '13.0.1', 'Jimmy Bogard', 600_000_000, 'A convention-based object-object mapper.', ['13.0.1', '12.0.1', '11.0.1']),
  P('Polly', '8.5.0', 'Michael Wolfenden, App vNext', 500_000_000, 'Polly is a .NET resilience and transient-fault-handling library.', ['8.5.0', '8.4.2', '7.2.4']),
  P('MediatR', '12.4.1', 'Jimmy Bogard', 400_000_000, 'Simple mediator implementation in .NET', ['12.4.1', '12.2.0', '11.1.0'], false),
  P('Humanizer', '2.14.1', 'Mehdi Khalili, Claire Novotny', 300_000_000, 'Humanizer meets all your .NET needs for manipulating and displaying strings, enums, dates, times, timespans, numbers and quantities.', ['3.0.0-beta.54', '2.14.1', '2.13.14']),
  P('Spectre.Console', '0.49.1', 'Patrik Svensson, Phil Scott', 150_000_000, 'A library that makes it easier to create beautiful console applications.', ['0.50.0-preview.0.5', '0.49.1', '0.48.0'], false),
];

const isPre = (v: string): boolean => v.includes('-');

export function mockSearch(query: string, prerelease: boolean): PackageHit[] {
  const q = query.trim().toLowerCase();
  const list = MOCK_PACKAGES.filter((p) => !q || p.id.toLowerCase().includes(q) || p.description.toLowerCase().includes(q));
  return list.map((p) => {
    const versions = p.versions.filter((v) => prerelease || !isPre(v));
    return { ...p, versions, version: versions[0] ?? p.version };
  });
}
