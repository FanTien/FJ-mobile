import type { LinkingOptions } from '@react-navigation/native';
import type { MainTabParamList, RootStackParamList } from '@/types';
import { currentWebRole } from '@/services/storage';

type Screen = keyof RootStackParamList | keyof MainTabParamList;
type Entry = {
  name: Screen;
  path: string;
  role?: 'USER' | 'COMPANY' | 'guest';
  id?: 'jobId' | 'companyId' | 'employeeId' | 'applicationId' | 'certId';
  tab?: boolean;
};

// Only these literal paths and positive numeric IDs may enter browser history.
// React Navigation keeps the full state in memory for Back/Forward in this tab.
const routes: Entry[] = [
  { name: 'Login', path: 'login', role: 'guest' },
  { name: 'Register', path: 'register', role: 'guest' },
  { name: 'VerifyOtp', path: 'verify-otp', role: 'guest' },
  { name: 'HomeTab', path: '', tab: true },
  { name: 'Profile', path: 'account', tab: true },
  { name: 'Search', path: 'companies', role: 'USER', tab: true },
  { name: 'Search', path: 'search', role: 'USER', tab: true },
  { name: 'Saved', path: 'saved', role: 'USER', tab: true },
  { name: 'CandidateSearch', path: 'candidates', role: 'COMPANY', tab: true },
  { name: 'JobManageTab', path: 'manage', role: 'COMPANY', tab: true },
  { name: 'ChangePassword', path: 'account/password' },
  { name: 'Notification', path: 'notifications' },
  { name: 'CompanyProfile', path: 'company', role: 'COMPANY' },
  { name: 'EditCompany', path: 'company/edit', role: 'COMPANY' },
  { name: 'JobManage', path: 'company/jobs', role: 'COMPANY' },
  { name: 'JobForm', path: 'company/jobs/new', role: 'COMPANY' },
  { name: 'JobForm', path: 'company/jobs/edit', role: 'COMPANY', id: 'jobId' },
  { name: 'JobDetail', path: 'company/jobs', role: 'COMPANY', id: 'jobId' },
  { name: 'Applicants', path: 'company/applicants', role: 'COMPANY', id: 'jobId' },
  { name: 'ApplicantDetail', path: 'company/applications', role: 'COMPANY', id: 'applicationId' },
  { name: 'EmployeePublicProfile', path: 'candidates', role: 'COMPANY', id: 'employeeId' },
  { name: 'EmployeeProfile', path: 'profile', role: 'USER' },
  { name: 'EditProfile', path: 'profile/edit', role: 'USER' },
  { name: 'EditSkills', path: 'profile/skills', role: 'USER' },
  { name: 'EditExperiences', path: 'profile/experience', role: 'USER' },
  { name: 'EditEducation', path: 'profile/education', role: 'USER' },
  { name: 'ManageCertificates', path: 'profile/certificates', role: 'USER' },
  { name: 'CertificateForm', path: 'profile/certificates/new', role: 'USER' },
  { name: 'CertificateForm', path: 'profile/certificates/edit', role: 'USER', id: 'certId' },
  { name: 'JobDetailUser', path: 'jobs', role: 'USER', id: 'jobId' },
  { name: 'ApplyJob', path: 'apply', role: 'USER', id: 'jobId' },
  { name: 'AtsResult', path: 'ats', role: 'USER', id: 'jobId' },
  { name: 'MyApplications', path: 'applications', role: 'USER' },
  { name: 'CompanyDetailUser', path: 'companies', role: 'USER', id: 'companyId' },
  { name: 'FollowedCompanies', path: 'following', role: 'USER' },
  { name: 'ReviewForm', path: 'reviews/edit', role: 'USER', id: 'companyId' },
  { name: 'ReviewForm', path: 'reviews/new', role: 'USER', id: 'companyId' },
];

function validId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

let destination: string | undefined;

// Remember a validated internal path only, never an external redirect or query string.
export function resumeAfterLogin() {
  const path = destination;
  destination = undefined;
  if (!path) return false;
  window.location.replace('/' + path);
  return true;
}

function parsePath(input: string) {
  const path = input.split(/[?#]/)[0].replace(/^\/|\/$/g, '');
  const role = currentWebRole();
  const login = { name: 'Login' };
  const home = { name: 'Home' };
  for (const entry of routes) {
    const suffix = path.slice(entry.path.length + 1);
    if (entry.id ? !path.startsWith(entry.path + '/') || !/^[1-9]\d*$/.test(suffix)
      || !validId(Number(suffix)) : path !== entry.path) continue;
    if (entry.role === 'guest') {
      if (role) return { routes: [home] };
      return { routes: entry.name === 'Register' ? [login, { name: 'Register' }] : [{ name: entry.name }] };
    }
    if (!role) {
      if (path) destination = path;
      return { routes: [login] };
    }
    if (entry.role && entry.role !== role) break;
    if (entry.tab) {
      const tab = { name: entry.name, params: entry.name === 'Search' ? { initialMode: path === 'companies' ? 'company' : 'job' } : undefined };
      return { routes: [{ name: 'Home', state: { routes: [tab] } }] };
    }
    // ATS is computed in memory. Reload returns to the job without resubmitting a CV.
    const name = entry.name === 'AtsResult' ? 'JobDetailUser'
      : entry.path === 'reviews/edit' ? 'CompanyDetailUser' : entry.name;
    const params = entry.id ? { [entry.id]: Number(suffix) } : undefined;
    return { routes: [home, { name, params }] };
  }
  return { routes: [role ? home : login] };
}

export const webLinking: LinkingOptions<RootStackParamList> = {
  prefixes: [],
  getStateFromPath: parsePath,
  getPathFromState(state) {
    const root = state.routes[state.index ?? state.routes.length - 1];
    const nested = root.state;
    const route = nested?.routes[nested.index ?? nested.routes.length - 1] ?? root;
    const params = (route.params ?? {}) as Record<string, unknown>;
    // An edit requires the existing review. Reopening the URL must never create a new one.
    const name = route.name;
    for (const entry of routes) {
      if (entry.name !== name) continue;
      if (name === 'ReviewForm' && (entry.path === 'reviews/edit') !== Boolean(params.review)) continue;
      if (name === 'Search') return params.initialMode === 'company' ? '/companies' : '/search';
      if (entry.id) {
        const id = params[entry.id];
        if (validId(id)) return '/' + entry.path + '/' + id;
      } else if (params.jobId == null && params.certId == null) {
        return '/' + entry.path;
      }
    }
    return '/';
  },
};
