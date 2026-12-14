import { gql } from '@apollo/client';
import { useApolloClient, useMutation } from '@apollo/client/react';
import { getCompanyInfoLengthError } from '@darun/companies-domain/info';
import {
  AdminCompaniesOnAllCompanyListTableDocument,
  CreateCompanyOnNewCompanyFormDocument,
} from '@darun/provider-graphql';
import { notifySavedWithRefresh } from '@darun/ui-admin';
import { useNavigate } from '@darun/utils-router';
import { useForm } from '@mantine/form';
import { notifications } from '@mantine/notifications';
import { useRef, useState } from 'react';

gql`
  mutation CreateCompanyOnNewCompanyForm($input: CreateCompanyInput!) {
    createCompany(input: $input) {
      company {
        id
      }
    }
  }
`;

type FormValues = {
  name?: string;
  type?: string;
  address?: string;
  startAt?: string | Date | null;
  startAtIsDisabled: boolean;
};

export function parseStartAtToIso(startAt?: string | Date | null): string | undefined {
  if (!startAt) return undefined;
  if (startAt instanceof Date) {
    return Number.isNaN(startAt.getTime()) ? undefined : startAt.toISOString();
  }
  if (typeof startAt === 'string') {
    const trimmed = startAt.trim();
    if (!trimmed) return undefined;
    const date = new Date(trimmed);
    return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
  }
  return undefined;
}

export function useNewCompanyForm() {
  const [startAtIsDisabled, setStartAtIsDisabled] = useState(false);
  const isSubmittingRef = useRef(false);
  const form = useForm<FormValues>({
    initialValues: {
      name: '',
      type: '',
      address: '',
      startAt: null,
      startAtIsDisabled: false,
    },
    mode: 'uncontrolled',
    validate: {
      name: value => (!value?.trim() ? '회사 이름을 입력해주세요.' : getCompanyInfoLengthError('name', value.trim())),
      type: value => (!value?.trim() ? '유형을 입력해주세요.' : getCompanyInfoLengthError('type', value.trim())),
      address: value => (!value?.trim() ? '주소를 입력해주세요.' : getCompanyInfoLengthError('address', value.trim())),
    },
  });
  const navigate = useNavigate();
  const client = useApolloClient();

  const [mutate, { loading }] = useMutation(CreateCompanyOnNewCompanyFormDocument, {
    onCompleted: ({ createCompany }) => {
      const id = createCompany?.company?.id;
      if (id) {
        const queries = [...client.getObservableQueries([AdminCompaniesOnAllCompanyListTableDocument])];
        notifySavedWithRefresh(() => Promise.all(queries.map(query => query.refetch())));
        form.reset();
        // Open the company just made instead of the full list, where it would have to be searched for again.
        navigate(`/companies/${encodeURIComponent(id)}`);
      }
    },
    onError: error => {
      isSubmittingRef.current = false;
      notifications.show({
        title: '오류 발생',
        message: error.message,
        color: 'red',
      });
    },
  });

  const handleToggleStartAtDisabled = (checked: boolean) => {
    setStartAtIsDisabled(checked);
    form.setFieldValue('startAtIsDisabled', checked);
  };

  const handleSubmit = (values: FormValues) => {
    const name = values.name?.trim();
    const type = values.type?.trim();
    const address = values.address?.trim();
    if (loading || isSubmittingRef.current || !name || !type || !address) return;
    const errors = {
      name: getCompanyInfoLengthError('name', name),
      type: getCompanyInfoLengthError('type', type),
      address: getCompanyInfoLengthError('address', address),
    };
    if (errors.name || errors.type || errors.address) {
      form.setErrors(errors);
      return;
    }
    isSubmittingRef.current = true;

    const startAt = startAtIsDisabled || values.startAtIsDisabled ? undefined : parseStartAtToIso(values.startAt);

    mutate({
      variables: {
        input: {
          name,
          type,
          address,
          startAt,
        },
      },
    })?.catch(() => {
      isSubmittingRef.current = false;
    });
  };

  return {
    handleSubmit,
    form,
    startAtIsDisabled,
    handleToggleStartAtDisabled,
    loading,
  };
}
