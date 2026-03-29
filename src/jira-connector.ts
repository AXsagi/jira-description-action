import axios, { AxiosInstance } from 'axios';
import { getInputs } from './action-inputs';
import { JIRA, JIRADetails } from './types';

export class JiraConnector {
  client: AxiosInstance | null = null;
  JIRA_BASE_URL: string;

  constructor() {
    const { JIRA_BASE_URL } = getInputs();
    this.JIRA_BASE_URL = JIRA_BASE_URL;
  }

  private async getClient(): Promise<AxiosInstance> {
    if (this.client) {
      return this.client;
    }

    const { JIRA_TOKEN, JIRA_BASE_URL, USE_SCOPED_TOKEN } = getInputs();

    const encodedToken = Buffer.from(JIRA_TOKEN).toString('base64');

    if (USE_SCOPED_TOKEN) {
      const cloudId = await this.resolveCloudId(JIRA_BASE_URL);
      console.log('Using scoped API token via Atlassian API gateway');
      this.client = axios.create({
        baseURL: `https://api.atlassian.com/ex/jira/${cloudId}/rest/api/3`,
        timeout: 2000,
        headers: { Authorization: `Basic ${encodedToken}` },
      });
    } else {
      this.client = axios.create({
        baseURL: `${JIRA_BASE_URL}/rest/api/3`,
        timeout: 2000,
        headers: { Authorization: `Basic ${encodedToken}` },
      });
    }

    return this.client;
  }

  private async resolveCloudId(baseUrl: string): Promise<string> {
    const url = `${baseUrl}/_edge/tenant_info`;
    console.log(`Resolving Cloud ID from ${url}`);
    try {
      const response = await axios.get<{ cloudId: string }>(url, { timeout: 5000 });
      const cloudId = response.data.cloudId;
      if (!cloudId) {
        throw new Error('Cloud ID not found in tenant_info response');
      }
      console.log(`Resolved Cloud ID: ${cloudId}`);
      return cloudId;
    } catch (error) {
      throw new Error(
        `Failed to resolve Atlassian Cloud ID from ${url}. Ensure jira-base-url is correct (e.g. https://your-domain.atlassian.net). Error: ${error.message}`
      );
    }
  }

  async getTicketDetails(key: string): Promise<JIRADetails> {
    console.log(`Fetching ${key} details from JIRA`);

    try {
      const issue: JIRA.Issue = await this.getIssue(key);
      const {
        fields: { issuetype: type, project, summary },
      } = issue;

      return {
        key,
        summary,
        url: `${this.JIRA_BASE_URL}/browse/${key}`,
        type: {
          name: type.name,
          icon: type.iconUrl,
        },
        project: {
          name: project.name,
          url: `${this.JIRA_BASE_URL}/browse/${project.key}`,
          key: project.key,
        },
      };
    } catch (error) {
      console.log(
        'Error fetching details from JIRA. Please check if token you provide is built correctly & API key has all needed permissions. https://github.com/cakeinpanic/jira-description-action#jira-token'
      );
      throw error;
    }
  }

  async getIssue(id: string): Promise<JIRA.Issue> {
    const client = await this.getClient();
    const url = `/issue/${id}?fields=project,summary,issuetype`;
    const response = await client.get<JIRA.Issue>(url);
    return response.data;
  }
}
