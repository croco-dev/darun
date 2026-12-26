'use client';

import { gql } from '@apollo/client';
import { useMutation, useLazyQuery, useQuery } from '@apollo/client/react';
import {
  RegisterProductCompanyOnEditProductCompanyDocument,
  SearchCompaniesOnEditProductCompanyDocument,
  TempProductBySlugOnProductCompanyInfoDocument,
} from '@darun/provider-graphql';
import { useNavigate } from '@darun/utils-router';
import { useForm } from '@mantine/form';
import { useThrottledCallback } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { useEffect, useRef, useState, useTransition } from 'react';

export const registerProductCompanyOnEditProductCompanyMutationDocument = gql`
  mutation RegisterProductCompanyOnEditProductCompany($input: RegisterProductCompanyInput!, $slug: String!) {
    registerProductCompany(input: $input, slug: $slug) {
      product {
        id
      }
    }
  }
`;

export const searchCompaniesOnEditProductCompanyQueryDocument = gql`
  query SearchCompaniesOnEditProductCompany($query: String!) {
    searchCompanies(query: $query) {
      id
      name
    }
  }
`;

type FormValues = {
  companyId: string;
};

export type CompanySearchStatus =
  | { kind: 'idle' }
  | { kind: 'loading'; query: string }
  | { kind: 'done'; query: string; count: number }
  | { kind: 'error'; query: string };

export type UseEditProductCompanyProps = {
  slug: string;
  onSubmit?: () => void;
  onCancel?: () => void;
  onSavingChange?: (saving: boolean) => void;
};

export function useEditProductCompany({ slug, onSubmit, onCancel, onSavingChange }: UseEditProductCompanyProps) {
  const navigate = useNavigate();
  const {
    data: currentProductData,
    loading: isLoading,
    error,
    refetch,
  } = useQuery(TempProductBySlugOnProductCompanyInfoDocument, {
    variables: { slug },
    fetchPolicy: 'network-only',
  });
  const isReady = !isLoading && !error && Boolean(currentProductData?.tempProductBySlug?.id);
  const isNotFound = !isLoading && !error && currentProductData?.tempProductBySlug === null;

  const [submitError, setSubmitError] = useState<string | null>(null);
  const [registerProductCompany, { loading }] = useMutation(RegisterProductCompanyOnEditProductCompanyDocument, {
    refetchQueries: [
      {
        query: TempProductBySlugOnProductCompanyInfoDocument,
        variables: { slug },
      },
    ],
    onCompleted: ({ registerProductCompany }) => {
      if (registerProductCompany?.product?.id) {
        form.resetDirty();
        notifications.show({ message: '저장되었습니다.', color: 'green' });
        if (onSubmit) {
          onSubmit();
        } else {
          navigate(`/products/${encodeURIComponent(slug)}`);
        }
      }
    },
    onError: error => {
      setSubmitError(error.message);
    },
  });

  useEffect(() => {
    onSavingChange?.(loading);
  }, [loading, onSavingChange]);

  const [search] = useLazyQuery(SearchCompaniesOnEditProductCompanyDocument, { fetchPolicy: 'network-only' });
  const [companies, setCompanies] = useState<{ label: string; value: string }[]>([]);
  const [selectedCompany, setSelectedCompany] = useState<{
    label: string;
    value: string;
  } | null>(null);
  const latestSearchRequestId = useRef(0);
  const [searchStatus, setSearchStatus] = useState<CompanySearchStatus>({ kind: 'idle' });

  const searchCompany = useThrottledCallback(async (query: string) => {
    const trimmedQuery = query.trim();

    if (!trimmedQuery) {
      latestSearchRequestId.current += 1;
      setCompanies([]);
      setSearchStatus({ kind: 'idle' });
      return;
    }

    const requestId = latestSearchRequestId.current + 1;
    latestSearchRequestId.current = requestId;
    setSearchStatus({ kind: 'loading', query: trimmedQuery });

    let data: Awaited<ReturnType<typeof search>>['data'] | undefined;
    try {
      ({ data } = await search({ variables: { query: trimmedQuery } }));
    } catch {
      if (requestId === latestSearchRequestId.current) {
        setCompanies([]);
        setSearchStatus({ kind: 'error', query: trimmedQuery });
      }
      return;
    }

    if (requestId !== latestSearchRequestId.current) {
      return;
    }

    const found =
      data?.searchCompanies?.map(({ id, name }) => ({
        label: name,
        value: id,
      })) ?? [];
    setCompanies(found);
    setSearchStatus({ kind: 'done', query: trimmedQuery, count: found.length });
  }, 500);

  const [searchValue, setSearchValue] = useState('');
  const [, startTransition] = useTransition();

  const handleSearchChange = (value: string) => {
    if (loading || !isReady || !form.initialized) return;
    setSearchValue(value);
    startTransition(() => {
      searchCompany(value);
    });
  };

  const currentCompany = currentProductData?.tempProductBySlug?.ownedCompany;

  const form = useForm<FormValues>({
    mode: 'uncontrolled',
    initialValues: {
      companyId: '',
    },
    onValuesChange: ({ companyId }) => {
      setSelectedCompany(previous => {
        if (companyId === currentCompany?.id) {
          return { label: currentCompany.name, value: currentCompany.id };
        }
        return (
          companies.find(company => company.value === companyId) ?? (previous?.value === companyId ? previous : null)
        );
      });
    },
    validate: {
      companyId: value => (!value ? '회사를 선택해주세요.' : null),
    },
  });

  useEffect(() => {
    if (!isReady) return;
    form.initialize({ companyId: currentCompany?.id ?? '' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReady, currentCompany?.id]);

  const handleSubmit = (values: FormValues) => {
    if (loading || !isReady || !form.initialized) return;
    if (!values.companyId) {
      form.setFieldError('companyId', '운영사를 선택해 주세요.');
      return;
    }
    setSubmitError(null);
    registerProductCompany({
      variables: { input: { companyId: values.companyId }, slug },
    })?.catch(() => {
      // Handled by onError
    });
  };

  const displayedCompanies = [
    ...(currentCompany
      ? [
          {
            label: `${currentCompany.name} (현재 연결됨)`,
            value: currentCompany.id,
          },
        ]
      : []),
    ...(selectedCompany ? [selectedCompany] : []),
    ...companies,
  ].filter((company, index, options) => options.findIndex(option => option.value === company.value) === index);

  const handleCancel = () => {
    if (onCancel) {
      onCancel();
    } else {
      navigate(`/products/${encodeURIComponent(slug)}`);
    }
  };

  return {
    form,
    handleSubmit,
    handleCancel,
    companies: displayedCompanies,
    searchValue,
    searchStatus,
    handleSearchChange,
    retrySearch: () => searchCompany(searchValue),
    loading,
    isLoading,
    isReady: isReady && form.initialized,
    isNotFound,
    error,
    retry: () => void refetch().catch(() => {}),
    submitError,
  };
}
