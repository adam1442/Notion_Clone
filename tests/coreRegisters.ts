// The registrations that stay in core (never disableable). Mirrors the feature imports of src/app/bootstrap.ts;
// tests/registries.golden.test.ts fails when the two lists drift apart.
import '@/features/trust/register';
import '@/features/updates/register';
import '@/features/explorer/register';
import '@/features/git/register';
import '@/features/terminal/register';
import '@/features/run/register';
import '@/features/debug/register';
import '@/features/problems/register';
import '@/features/nuget/register';
import '@/features/search/register';
import '@/shell/sidebar/register';
import '@/features/bookmarks/register'; // after search: adds a Search Everywhere provider
import '@/features/notifications/register';
import '@/features/statusbar/register';
import '@/features/editor/register';
import '@/features/lsp/register';
import '@/features/inlay/register';
import '@/features/codelens/register';
import '@/features/xaml/register';
import '@/features/recovery/register';
import '@/features/tests/register';
import '@/features/services/register'; // after lsp: overrides lsp.showLog with the Output viewer
import '@/features/settings/register';
import '@/features/diagnostics/register';
import '@/features/resources/register';
import '@/features/about/register';
import '@/features/welcome/register';
import '@/features/project/properties/register';
import '@/features/plugins/register';
